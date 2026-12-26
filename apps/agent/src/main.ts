import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { type JobContext, ServerOptions, cli, defineAgent, llm, log, voice } from '@livekit/agents';
import * as openai from '@livekit/agents-plugin-openai';
import { ParticipantKind, type RemoteParticipant, RoomEvent } from '@livekit/rtc-node';
import { AGENT_NAME, DispatchMetadata, STAGE_TOPIC } from '@magician/contracts';
import { z } from 'zod';
import { ApiReporter } from './api-client.js';
import { VISITOR_WAIT_MS } from './limits.js';
import { PERSONA } from './persona.js';
import { replyPlayed } from './reply.js';
import { type HostPort, type StagePort, TrickSession } from './session.js';
import { withTimeout } from './timeout.js';

const REQUIRED_ENV = [
  'LIVEKIT_URL',
  'LIVEKIT_API_KEY',
  'LIVEKIT_API_SECRET',
  'OPENAI_API_KEY',
  'API_URL',
  'AGENT_SECRET',
] as const;
type RequiredEnv = Record<(typeof REQUIRED_ENV)[number], string>;

/** CLI commands that start a worker, as opposed to --help or download-files. */
const WORKER_COMMANDS = new Set(['dev', 'start', 'connect']);

/** A warm voice for the magician, one of the realtime model's built in voices. */
const VOICE = 'ash';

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

function magicianTools(trick: TrickSession) {
  return [
    llm.tool({
      name: 'begin_trick',
      description:
        'Start the trick and put the first spread of cards on screen. Call it once the visitor has a secret card in mind, ' +
        'and again only if a tool offered a fresh attempt and the visitor accepted it.',
      execute: async (_, { ctx }) => trick.begin(replyPlayed(ctx.speechHandle)),
    }),
    llm.tool({
      name: 'record_answer',
      description:
        'Record the visitor\'s answer about the spread now on screen. Call it only on a clear yes or no to the question ' +
        'whether their card is among these cards. Never call it on an unclear answer, ask again instead.',
      parameters: z.object({
        inSpread: z.boolean().describe('true if the visitor said yes, their card is on screen; false if they said no'),
      }),
      execute: async ({ inSpread }, { ctx }) => trick.recordAnswer(inSpread, replyPlayed(ctx.speechHandle)),
    }),
    llm.tool({
      name: 'repeat_spread',
      description:
        'Show the current spread again. Call it when the visitor asks to see the cards again or did not catch the question.',
      execute: async (_, { ctx }) => trick.repeatSpread(replyPlayed(ctx.speechHandle)),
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

    const encoder = new TextEncoder();
    const stage: StagePort = {
      async publish(event) {
        const participant = ctx.room.localParticipant;
        if (!participant) throw new Error('not connected to the room');
        await participant.publishData(encoder.encode(JSON.stringify(event)), { reliable: true, topic: STAGE_TOPIC });
      },
    };
    const reporter = new ApiReporter(env.API_URL, meta.showId, env.AGENT_SECRET, warn);
    const session = new voice.AgentSession();
    // The magician's voice, and its way out: the same leave() a visitor leaving goes through, below.
    const host: HostPort = {
      async speak(instructions) {
        await session.generateReply({ instructions }).waitForPlayout();
      },
      leave: (reason) => leave(reason),
    };
    const trick = new TrickSession(meta, stage, reporter, host, warn);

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

    // Any word from the visitor resets the silence watch.
    session.on(voice.AgentSessionEventTypes.UserStateChanged, (ev) => {
      if (ev.newState === 'speaking') trick.heard();
    });

    const agent = new voice.Agent({
      instructions: PERSONA,
      tools: magicianTools(trick),
      llm: new openai.realtime.RealtimeModel({ voice: VOICE, apiKey: env.OPENAI_API_KEY }),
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

    trick.open();
    session.generateReply({
      instructions:
        'Begin the show. Greet the visitor with your exact opening line, then ask them to think of any card from a normal deck and keep it secret.',
    });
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
  cli.runApp(new ServerOptions({ agent: fileURLToPath(import.meta.url), agentName: AGENT_NAME }));
}
