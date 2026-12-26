'use client';

import { STAGE_TOPIC, StageEvent, type CreateShowResponse } from '@magician/contracts';
import {
  RoomAudioRenderer,
  RoomContext,
  useAudioPlayback,
  useDataChannel,
  useLocalParticipant,
  useTrackVolume,
  useVoiceAssistant,
} from '@livekit/components-react';
import { type LocalAudioTrack, MediaDeviceFailure, Room, RoomEvent } from 'livekit-client';
import {
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useState,
  type ActionDispatch,
  type ReactNode,
} from 'react';
import { Deck, type DeckMotion } from './deck';
import { HeardMarker } from './heard-marker';
import { Reveal } from './reveal';
import { Spread } from './spread';
import { CornerMark, HeroTitle } from './title';
import { VoiceMeter } from './voice-meter';
import { isLive, stageReducer, type StageAction, type StageState } from '@/lib/stage-state';
import { createPacer } from '@/lib/stage-pacer';
import { UNREACHABLE, startShow } from '@/lib/start-show';

const MIC_NOT_FOUND = 'No microphone was found. Plug one in and try again.';
const MIC_FAILED = 'The microphone could not be opened.';
/** How long the table waits for the magician to sit down after the visitor joins. */
const AGENT_WAIT_MS = 20_000;

type Dispatch = ActionDispatch<[action: StageAction]>;

/* The frame */

interface StageFrameProps {
  /** Current spread number, if a spread is on the table. */
  step?: number | null;
  /** Shows the small name in the corner. Off while the large title holds the table. */
  mark?: boolean;
  /** What lies on the table. */
  children?: ReactNode;
  /** The voice meter, set under the table. */
  meter?: ReactNode;
  /** A quiet control at the foot of the table, left of the meter. */
  aside?: ReactNode;
  /** A notice at the foot of the table, right of the meter. */
  end?: ReactNode;
}

/** The felt, the lamp over it, and the quiet frame around the table. */
export function StageFrame({ step = null, mark = true, children, meter, aside, end }: StageFrameProps) {
  // Keeps the last number while the label fades out, so it never fades out blank.
  const [lastStep, setLastStep] = useState(step);
  if (step !== null && step !== lastStep) setLastStep(step);
  return (
    <main className="stage grid h-dvh min-h-[560px] grid-rows-[auto_1fr_auto] px-4 sm:px-8 lg:px-12">
      <header className="relative z-20 flex h-11 items-end justify-between sm:h-14">
        <CornerMark shown={mark} />
        <p
          className="text-[13px] tabular-nums text-[var(--chalk-dim)] transition-opacity duration-500"
          style={{ opacity: step === null ? 0 : 1 }}
          aria-live="polite"
        >
          Spread <span className="text-chalk">{lastStep ?? ''}</span>
        </p>
      </header>
      <section className="table-top relative z-0 min-h-0 py-4 sm:py-6">{children}</section>
      <div className="lamp-falloff z-10" aria-hidden />
      <footer className="relative z-20 grid h-16 grid-cols-[1fr_auto_1fr] items-center gap-3 pb-3 sm:gap-4 sm:h-20 sm:pb-5">
        <div className="justify-self-start">{aside}</div>
        <div>{meter}</div>
        <div className="justify-self-end text-right">{end}</div>
      </footer>
    </main>
  );
}

/* What the table shows for each phase */

interface StageViewProps {
  state: StageState;
  /** The voice meter. Defaults to a resting one. */
  meter?: ReactNode;
  onBegin?: () => void;
  onLeave?: () => void;
  /** Shown at the foot of the table while the show is live, for example when the browser holds back sound. */
  notice?: ReactNode;
}

export function StageView({ state, meter, onBegin, onLeave, notice }: StageViewProps) {
  const live = isLive(state);
  const seated = live && state.phase !== 'connecting';
  return (
    <StageFrame
      step={state.phase === 'spread' ? state.step : null}
      mark={live}
      meter={<div className="meter-slot" data-shown={seated || undefined}>{meter ?? <VoiceMeter magician={0} visitor={0} />}</div>}
      aside={seated && onLeave ? <TextButton onClick={onLeave} quiet short="Leave">Leave the table</TextButton> : null}
      end={seated ? notice : null}
    >
      <TableTop state={state} onBegin={onBegin} />
    </StageFrame>
  );
}

const NO_CARDS: string[] = [];

/**
 * The table in layers that stay mounted, so every change is a motion and not a cut: the title
 * rises away, the deck shuffles, the spread deals out of the deck and gathers back into it.
 */
function TableTop({ state, onBegin }: { state: StageState; onBegin?: () => void }) {
  const { phase } = state;
  const live = isLive(state);
  const dealing = phase === 'spread';
  const motion: DeckMotion = phase === 'idle' ? 'riffle' : phase === 'connecting' ? 'shuffle' : 'rest';
  return (
    <div className="table-layers">
      <HeroTitle away={live} />
      <div className="deck-layer" data-away={dealing || phase === 'reveal' || undefined}>
        <div className="deck-enter">
          <Deck motion={motion} />
        </div>
      </div>
      {live && phase !== 'connecting' && (
        <div className="absolute inset-0">
          <Spread step={dealing ? state.step : 0} cards={dealing ? state.cards : NO_CARDS} />
          <HeardMarker heard={dealing ? state.heard : undefined} />
        </div>
      )}
      {phase === 'reveal' && (
        <div className="absolute inset-0 flex items-center justify-center">
          <Reveal key={state.card} code={state.card} />
        </div>
      )}
      <Words state={state} onBegin={onBegin} />
    </div>
  );
}

/** At most one line and one control, under the deck. */
function Words({ state, onBegin }: { state: StageState; onBegin?: () => void }) {
  let line: ReactNode = null;
  let action: ReactNode = null;
  let note: string | null = null;
  switch (state.phase) {
    case 'idle':
      action = <BeginButton onClick={onBegin}>Begin</BeginButton>;
      note = 'Sound on. The magician will ask for your microphone.';
      break;
    case 'connecting':
      line = <span className="calling">Calling the magician</span>;
      break;
    case 'mic-blocked':
      line = 'Allow the microphone so the magician can hear you.';
      action = <TextButton onClick={onBegin}>Try again</TextButton>;
      break;
    case 'error':
      line = state.message;
      action = <TextButton onClick={onBegin}>Try again</TextButton>;
      break;
    case 'ended':
      line = 'Thank you for playing.';
      action = <TextButton onClick={onBegin}>Begin again</TextButton>;
      break;
  }
  return (
    <div className="words">
      <div key={state.phase} className="words-swap flex flex-col items-center">
        <p role="status" className="max-w-[44ch] text-[15px] leading-[1.45] text-chalk empty:hidden">
          {line}
        </p>
        {action && <div className={line ? 'mt-3' : undefined}>{action}</div>}
        {note && <p className="mt-4 text-[13px] leading-[1.45] text-[var(--chalk-dim)]">{note}</p>}
      </div>
    </div>
  );
}

function Chevron() {
  return (
    <svg className="begin-chevron" width="7" height="11" viewBox="0 0 7 11" aria-hidden>
      <path d="M1.25 1.25 5.5 5.5 1.25 9.75" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function BeginButton({ onClick, children }: { onClick?: () => void; children: string }) {
  return (
    <button type="button" onClick={onClick} className="begin">
      <span className="begin-label">{children}</span>
      <Chevron />
    </button>
  );
}

function TextButton({
  onClick,
  children,
  quiet = false,
  short,
}: {
  onClick?: () => void;
  children: string;
  quiet?: boolean;
  /** A shorter label for phones, where the footer is tight. The full label stays the name. */
  short?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={short ? children : undefined}
      className={quiet ? 'text-button text-button--quiet' : 'text-button'}
    >
      {short ? (
        <>
          <span className="sm:hidden" aria-hidden>
            {short}
          </span>
          <span className="hidden sm:inline" aria-hidden>
            {children}
          </span>
        </>
      ) : (
        children
      )}
    </button>
  );
}

/* The live show */

/** Asks for the microphone up front, so a refusal costs no show. The probe is let go at once. */
async function askForMicrophone(): Promise<void> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw Object.assign(new Error('No media devices'), { name: 'NotAllowedError' });
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  stream.getTracks().forEach((track) => track.stop());
}

function micAction(err: unknown): StageAction {
  const name = err instanceof Error ? err.name : '';
  const failure = MediaDeviceFailure.getFailure(err);
  if (name === 'NotAllowedError' || name === 'SecurityError' || failure === MediaDeviceFailure.PermissionDenied) {
    return { type: 'mic-blocked' };
  }
  if (name === 'NotFoundError' || failure === MediaDeviceFailure.NotFound) {
    return { type: 'error', message: MIC_NOT_FOUND };
  }
  return { type: 'error', message: MIC_FAILED };
}

/** The stage, live: starts a show, joins its room, and lets the magician drive the table. */
export function Stage() {
  const [state, dispatch] = useReducer(stageReducer, { phase: 'idle' });
  const [room, setRoom] = useState<Room | null>(null);
  const attempt = useRef(0);

  // The attempt a Begin press is running, 0 when none. A second press while one runs is ignored,
  // so a double click never asks for the microphone twice or spends two shows.
  const busy = useRef(0);

  const begin = useCallback(async () => {
    if (busy.current) return;
    const id = ++attempt.current;
    busy.current = id;
    const stale = () => id !== attempt.current;
    dispatch({ type: 'begin' });

    // Made inside the click, so the browser lets the magician's voice play.
    const next = new Room();
    void next.startAudio().catch(() => {});
    // Every way out of a stale attempt lets go of its room, connected or not.
    const drop = () => void next.disconnect();

    try {
      try {
        await askForMicrophone();
      } catch (err) {
        drop();
        if (!stale()) dispatch(micAction(err));
        return;
      }
      if (stale()) return drop();

      let show: CreateShowResponse;
      try {
        show = await startShow();
      } catch (err) {
        drop();
        if (!stale()) dispatch({ type: 'error', message: err instanceof Error ? err.message : UNREACHABLE });
        return;
      }
      if (stale()) return drop();

      next.on(RoomEvent.Disconnected, () => {
        if (!stale()) dispatch({ type: 'disconnected' });
      });
      setRoom(next);

      try {
        await next.connect(show.livekitUrl, show.token);
      } catch {
        drop();
        if (!stale()) dispatch({ type: 'error', message: UNREACHABLE });
        return;
      }
      if (stale()) return drop();
      dispatch({ type: 'connected' });

      try {
        await next.localParticipant.setMicrophoneEnabled(true);
      } catch (err) {
        if (!stale()) dispatch(micAction(err));
      }
      if (stale()) drop();
    } finally {
      if (busy.current === id) busy.current = 0;
    }
  }, []);

  /** Ends the running attempt: its own flow sees it is stale and lets go of its room. */
  const abandon = useCallback(() => {
    attempt.current++;
    busy.current = 0;
  }, []);

  const leave = useCallback(() => dispatch({ type: 'leave' }), []);

  // Whenever the show is over, for any reason, let go of the room.
  const live = isLive(state);
  useEffect(() => {
    if (live || !room) return;
    abandon();
    void room.disconnect();
    setRoom(null);
  }, [live, room, abandon]);

  // Leaving the page ends the attempt and leaves the room, so the magician knows the visitor
  // has gone and no microphone stays open behind a closed page.
  const roomRef = useRef<Room | null>(null);
  roomRef.current = room;
  useEffect(
    () => () => {
      abandon();
      void roomRef.current?.disconnect();
    },
    [abandon],
  );

  // The tree keeps its shape with or without a room, so the table never remounts mid show.
  return (
    <RoomContext.Provider value={room ?? undefined}>
      {room && <RoomAudioRenderer />}
      {room && <StageLink state={state} dispatch={dispatch} />}
      <StageView
        state={state}
        onBegin={begin}
        onLeave={leave}
        meter={room ? <Voices /> : undefined}
        notice={room ? <SoundPrompt /> : null}
      />
    </RoomContext.Provider>
  );
}

const decoder = new TextDecoder();

/** Turns what the room says into stage actions: stage events, and the magician coming and going. */
function StageLink({ state, dispatch }: { state: StageState; dispatch: Dispatch }) {
  // A heard answer stays on the spread for a beat before the next event moves the table.
  const [pacer] = useState(() => createPacer((event) => dispatch({ type: 'event', event })));
  useEffect(() => () => pacer.dispose(), [pacer]);

  // Stable on purpose: the hook sets its listener up again whenever this function changes.
  const onMessage = useCallback(
    (message: { payload: Uint8Array }) => {
      let json: unknown;
      try {
        json = JSON.parse(decoder.decode(message.payload));
      } catch {
        return;
      }
      const parsed = StageEvent.safeParse(json);
      if (parsed.success) pacer.push(parsed.data);
    },
    [pacer],
  );
  useDataChannel(STAGE_TOPIC, onMessage);

  const { agent } = useVoiceAssistant();
  const seen = useRef(false);
  useEffect(() => {
    if (agent) seen.current = true;
    else if (seen.current) dispatch({ type: 'disconnected' });
  }, [agent, dispatch]);

  // Joined, but the magician never sat down.
  const waiting = state.phase === 'greeting' && !agent;
  useEffect(() => {
    if (!waiting || seen.current) return;
    const id = setTimeout(() => dispatch({ type: 'error', message: UNREACHABLE }), AGENT_WAIT_MS);
    return () => clearTimeout(id);
  }, [waiting, dispatch]);

  return null;
}

/** Both voices, on their own so their 30 updates a second only redraw the meter. */
function Voices() {
  const { audioTrack } = useVoiceAssistant();
  const magician = useTrackVolume(audioTrack);
  const { microphoneTrack } = useLocalParticipant();
  const visitor = useTrackVolume(microphoneTrack?.track as LocalAudioTrack | undefined);
  return <VoiceMeter magician={Math.min(1, magician * 1.8)} visitor={Math.min(1, visitor * 1.8)} />;
}

/** Only shows when the browser holds back sound until the visitor taps. */
function SoundPrompt() {
  const { canPlayAudio, startAudio } = useAudioPlayback();
  if (canPlayAudio) return null;
  return <TextButton onClick={() => void startAudio()}>Tap to hear the magician</TextButton>;
}
