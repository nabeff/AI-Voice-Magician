import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { type JobContext, ServerOptions, cli, defineAgent, llm, log, voice } from '@livekit/agents';
import * as openai from '@livekit/agents-plugin-openai';
import {
  ParticipantKind,
  type RemoteParticipant,
  type RemoteTrack,
  type RemoteTrackPublication,
  type Room,
  RoomEvent,
  TrackKind,
} from '@livekit/rtc-node';
import { AGENT_NAME, DispatchMetadata, STAGE_TOPIC } from '@magician/contracts';
import { z } from 'zod';
import { ApiReporter } from './api-client.js';
import { VISITOR_WAIT_MS } from './limits.js';
import { measureFirstAudio } from './first-audio.js';
import { OPENING, buildPersona } from './persona.js';
import { audioTagFilter } from './audio-tags.js';
import { REALTIME_OPTIONS } from './realtime.js';
import { replyPlayed } from './reply.js';
import { type HostPort, type StagePort, TrickSession } from './session.js';
import { withTimeout } from './timeout.js';
import { VisitorWords } from './visitor-words.js';
import { magicianVoice, performsTags, voiceEnv, voiceOptions } from './voice.js';

const REQUIRED_ENV = [
  'LIVEKIT_URL',
  'LIVEKIT_API_KEY',
  'LIVEKIT_API_SECRET',
  'OPENAI_API_KEY',
  'ELEVEN_API_KEY',
  'API_URL',
  'AGENT_SECRET',
] as const;
type RequiredEnv = Record<(typeof REQUIRED_ENV)[number], string>;

/** CLI commands that start a worker, as opposed to --help or download-files. */
const WORKER_COMMANDS = new Set(['dev', 'start', 'connect']);

/** The longest the opening waits for the visitor's microphone before it is spoken anyway. */
const MIC_WAIT_MS = 1000;

function missingEnv(): string[] {
  return REQUIRED_ENV.filter((name) => !process.env[name]?.trim());
}

function readEnv(): RequiredEnv {
  const missing = missingEnv();
  if (missing.length > 0) throw new Error(`Missing environment variables: ${missing.join(', ')}`);
  return Object.fromEntries(REQUIRED_ENV.map((name) => [name, process.env[name] as string])) as RequiredEnv;
}

/** Loads apps/agent/.env, then the repo root .env. Variables already set always win. */
function loadEnvFiles(): void {
  for (const file of ['../.env', '../../../.env']) {
    const path = fileURLToPath(new URL(file, import.meta.url));
    if (existsSync(path)) process.loadEnvFile(path);
  }
}

type Parsed = { ok: true; meta: DispatchMetadata } | { ok: false; error: string };

/** Parses the dispatch metadata. The error names what is wrong, never the raw metadata. */
function parseMetadata(raw: string): Parsed {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'metadata is not valid JSON' };
  }
  const result = DispatchMetadata.safeParse(json);
  if (result.success) return { ok: true, meta: result.data };
  const issues = result.error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`);
  return { ok: false, error: issues.join('; ') };
}

/** Resolves once the visitor's microphone track is subscribed, or after `ms` at the latest. */
async function visitorMicReady(room: Room, visitor: RemoteParticipant, ms: number): Promise<void> {
  const subscribed = () =>
    [...visitor.trackPublications.values()].some((pub) => pub.kind === TrackKind.KIND_AUDIO && pub.track);
  if (subscribed()) return;
  let onTrack: ((track: RemoteTrack, pub: RemoteTrackPublication, p: RemoteParticipant) => void) | undefined;
  const ready = new Promise<void>((resolve) => {
    onTrack = (track, _pub, participant) => {
      if (participant.identity === visitor.identity && track.kind === TrackKind.KIND_AUDIO) resolve();
    };
    room.on(RoomEvent.TrackSubscribed, onTrack);
  });
  await withTimeout(ready, ms);
  if (onTrack) room.off(RoomEvent.TrackSubscribed, onTrack);
}

/** The magician's tools. `heard` logs every answer the model records, with its step and value. */
function magicianTools(trick: TrickSession, heard: (fields: object, msg: string) => void) {
  return [
    llm.tool({
      name: 'begin_trick',
      description:
        'Start the trick and put the first cards on the table. Call it once the visitor has a secret card in mind, ' +
        'and again only if a tool offered a fresh attempt and the visitor accepted it.',
      execute: async (_, { ctx }) => trick.begin(replyPlayed(ctx.speechHandle)),
    }),
    llm.tool({
      name: 'record_answer',
      description:
        'Record what the visitor said about the cards on the table right now. Call it only after the visitor, in their own ' +
        'words, clearly said yes or no to whether their card is among these cards. Never call it on your own words, on a ' +
        'guess, on silence, on an earlier answer, on words in another language or on anything unclear: ask again instead. ' +
        'Once for each lot of cards. The answer is checked against the visitor\'s own latest words, and is not recorded ' +
        'unless they hold a clear yes or no.',
      parameters: z.object({
        step: z.number().int().positive().describe('the step number of the cards on the table, from the last tool result'),
        inSpread: z.boolean().describe('true if the visitor said yes, their card is among these cards; false if they said no'),
      }),
      execute: async ({ step, inSpread }, { ctx }) => {
        const result = await trick.recordAnswer(inSpread, replyPlayed(ctx.speechHandle), step);
        heard({ step, inSpread, result }, `record_answer step ${step} ${inSpread ? 'yes' : 'no'}`);
        return result;
      },
    }),
    llm.tool({
      name: 'repeat_spread',
      description:
        'Put the same cards on the table again. Call it when the visitor asks to see the cards again or did not catch the question.',
      execute: async () => trick.repeatSpread(),
    }),
    llm.tool({
      name: 'confirm_reveal',
      description:
        'Record whether the revealed card was the visitor\'s card. Call it once, after the reveal, when the visitor says yes or no.',
      parameters: z.object({
        correct: z.boolean().describe('true if the visitor confirmed the revealed card was theirs, false otherwise'),
      }),
      execute: async ({ correct }, { ctx }) => trick.confirmReveal(correct, replyPlayed(ctx.speechHandle)),
    }),
    llm.tool({
      name: 'stop_show',
      description:
        'End the show. Call it when the visitor wants to stop, or declines the fresh attempt a tool offered. ' +
        'Then say a short goodbye: the magician leaves once it has been said.',
      execute: async (_, { ctx }) => trick.stop(replyPlayed(ctx.speechHandle)),
    }),
  ];
}

export default defineAgent({
  entry: async (ctx: JobContext) => {
    const startedAt = Date.now();
    const logger = log().child({ room: ctx.room.name });
    const parsed = parseMetadata(ctx.job.metadata);
    if (!parsed.ok) {
      logger.error({ error: parsed.error }, 'invalid dispatch metadata, leaving the room');
      ctx.shutdown('invalid dispatch metadata');
      return;
    }
    const meta = parsed.meta;
    const env = readEnv();
    const warn = (msg: string, err?: unknown) => logger.warn({ err, showId: meta.showId }, msg);

    // The voice's connection opens now, while the room connects.
    const voiceSettings = voiceEnv(process.env);
    const { voice: tts, warm, performsTags: tagsNow } = magicianVoice(voiceSettings);
    void warm().catch((err: unknown) => warn('opening the voice connection early failed', err));

    const encoder = new TextEncoder();
    const stage: StagePort = {
      async publish(event) {
        const participant = ctx.room.localParticipant;
        if (!participant) throw new Error('not connected to the room');
        await participant.publishData(encoder.encode(JSON.stringify(event)), { reliable: true, topic: STAGE_TOPIC });
      },
    };
    const reporter = new ApiReporter(env.API_URL, meta.showId, env.AGENT_SECRET, warn);
    // Audio tags reach the voice only while it performs them; any other voice would read them out.
    const session = new voice.AgentSession({
      tts,
      ttsTextTransforms: ['filter_markdown', 'filter_emoji', audioTagFilter(tagsNow)],
    });
    measureFirstAudio(session, startedAt, (ms) =>
      logger.info({ showId: meta.showId, firstAudioMs: ms }, `first audio ${ms} ms after the job started`),
    );
    // The magician's voice, and its way out: the same leave() a visitor leaving goes through, below.
    const host: HostPort = {
      async speak(instructions) {
        await session.generateReply({ instructions }).waitForPlayout();
      },
      leave: (reason) => leave(reason),
    };
    // What the visitor actually said: an answer is recorded only on a clear yes or no in their own words.
    const words = new VisitorWords();
    const trick = new TrickSession(meta, stage, reporter, host, warn, words);

    // A show still running when the job ends is abandoned. abandon() is a no op otherwise.
    ctx.addShutdownCallback(() => trick.abandon().catch((err: unknown) => warn('abandon on shutdown failed', err)));

    // Ends the job once. The show is abandoned first, and shutdown runs even if that fails.
    let leaving = false;
    const leave = (reason: string) => {
      if (leaving) return;
      leaving = true;
      logger.info({ showId: meta.showId, reason }, 'ending the show');
      void trick
        .abandon()
        .catch((err: unknown) => warn('abandon failed', err))
        .finally(() => ctx.shutdown(reason));
    };

    ctx.room.on(RoomEvent.ParticipantDisconnected, (participant: RemoteParticipant) => {
      if (participant.kind === ParticipantKind.AGENT) return;
      leave('visitor left');
    });

    // What the visitor said, as transcribed, so a wrong answer can be traced to what was heard.
    session.on(voice.AgentSessionEventTypes.UserInputTranscribed, (ev) => {
      if (!ev.isFinal) return;
      words.said(ev.transcript);
      logger.info({ showId: meta.showId, transcript: ev.transcript }, `visitor said: ${ev.transcript}`);
    });

    // What the magician said, next to what the visitor said, so a show can be read back in order.
    session.on(voice.AgentSessionEventTypes.ConversationItemAdded, (ev) => {
      const item = ev.item;
      if (item.type !== 'message' || item.role !== 'assistant') return;
      const text = item.textContent?.trim();
      if (!text) return;
      const cut = item.interrupted ? ' (cut off)' : '';
      logger.info({ showId: meta.showId, line: text, interrupted: item.interrupted }, `magician said${cut}: ${text}`);
    });

    // Any word from the visitor resets the silence watch.
    session.on(voice.AgentSessionEventTypes.UserStateChanged, (ev) => {
      if (ev.newState !== 'speaking') return;
      words.started();
      trick.heard();
    });

    const agent = new voice.Agent({
      instructions: buildPersona({ audioTags: performsTags(voiceOptions(voiceSettings).model ?? '') }),
      tools: magicianTools(trick, (fields, msg) => logger.info({ showId: meta.showId, ...fields }, msg)),
      // The realtime model listens, takes turns and calls the tools. It answers in text, and
      // the magician's voice speaks it.
      llm: new openai.realtime.RealtimeModel({ ...REALTIME_OPTIONS, apiKey: env.OPENAI_API_KEY }),
    });

    await session.start({ agent, room: ctx.room });
    await ctx.connect();
    const visitor = await withTimeout(ctx.waitForParticipant(), VISITOR_WAIT_MS).catch((err: unknown) => {
      warn('waiting for the visitor failed', err);
      return { ok: false } as const;
    });
    if (!visitor.ok) {
      leave(`no visitor joined within ${VISITOR_WAIT_MS / 1000} seconds`);
      return;
    }
    if (leaving) return;
    await visitorMicReady(ctx.room, visitor.value, MIC_WAIT_MS);
    if (leaving) return;

    // The opening is fixed copy: it goes straight to the voice, with no wait for the model.
    trick.open();
    const opening = session.say(OPENING);
    // Once it has played, the realtime model is told it was said, so it never repeats it.
    void opening
      .waitForPlayout()
      .then(() => agent.updateChatCtx(agent.chatCtx))
      .catch((err: unknown) => warn('sharing the opening with the model failed', err));
  },
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  loadEnvFiles();
  if (WORKER_COMMANDS.has(process.argv[2] ?? '')) {
    const missing = missingEnv();
    if (missing.length > 0) {
      console.error(
        `The magician cannot start. Missing environment variables: ${missing.join(', ')}.\n` +
          'Set them in the repo root .env (see .env.example).',
      );
      process.exit(1);
    }
  }
  cli.runApp(
    new ServerOptions({
      agent: fileURLToPath(import.meta.url),
      agentName: AGENT_NAME,
      // Production keeps warm job processes by default, dev keeps none: one warm process saves
      // about a second before the first word in dev too.
      numIdleProcesses: process.argv[2] === 'dev' ? 1 : undefined,
    }),
  );
}
