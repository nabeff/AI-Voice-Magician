import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createContext } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// A show request the test settles by hand.
const show = vi.hoisted(() => {
  let settle: ((value: unknown) => void) | null = null;
  return {
    calls: 0,
    pending: () => settle !== null,
    resolve(value: unknown) {
      settle?.(value);
      settle = null;
    },
    start: () => {
      show.calls++;
      return new Promise((resolve) => {
        settle = resolve;
      });
    },
    reset() {
      show.calls = 0;
      settle = null;
    },
  };
});

// What the room says to the stage: stage events on the data topic, and the magician in the room or not.
const link = vi.hoisted(() => ({
  onMessage: null as ((message: { payload: Uint8Array }) => void) | null,
  agent: undefined as { identity: string } | undefined,
}));

// Every Room the stage makes, with connect and the microphone held open until the test says so.
const rooms = vi.hoisted(() => {
  const made: FakeRoom[] = [];
  class FakeRoom {
    connected = false;
    connects = 0;
    disconnects = 0;
    handlers = new Map<string, () => void>();
    private finishConnect: (() => void) | null = null;
    private finishMic: (() => void) | null = null;
    constructor() {
      made.push(this);
    }
    startAudio = async () => {};
    on(event: string, handler: () => void) {
      this.handlers.set(event, handler);
      return this;
    }
    connect = () => {
      this.connects++;
      return new Promise<void>((resolve) => {
        this.finishConnect = () => {
          this.connected = true;
          resolve();
        };
      });
    };
    disconnect = async () => {
      this.disconnects++;
      this.connected = false;
    };
    localParticipant = {
      setMicrophoneEnabled: () =>
        new Promise<void>((resolve) => {
          this.finishMic = resolve;
        }),
    };
    endConnect() {
      this.finishConnect?.();
    }
    endMic() {
      this.finishMic?.();
    }
  }
  return { made, FakeRoom };
});

vi.mock('@/lib/start-show', () => ({ UNREACHABLE: 'The magician could not be reached.', startShow: show.start }));
vi.mock('livekit-client', () => ({
  Room: rooms.FakeRoom,
  RoomEvent: { Disconnected: 'disconnected' },
  MediaDeviceFailure: { getFailure: () => undefined, PermissionDenied: 'PermissionDenied', NotFound: 'NotFound' },
}));
vi.mock('@livekit/components-react', () => ({
  RoomContext: createContext(undefined),
  RoomAudioRenderer: () => null,
  useDataChannel: (_topic: string, onMessage: (message: { payload: Uint8Array }) => void) => {
    link.onMessage = onMessage;
    return {};
  },
  useVoiceAssistant: () => ({ agent: link.agent, audioTrack: undefined }),
  useTrackVolume: () => 0,
  useLocalParticipant: () => ({ microphoneTrack: undefined }),
  useAudioPlayback: () => ({ canPlayAudio: true, startAudio: async () => {} }),
}));

const { Stage } = await import('@/components/stage');

const SHOW = { showId: 's1', roomName: 'r1', token: 't', livekitUrl: 'wss://example.test' };

/** Lets every settled promise run its continuation. */
const flush = () => act(async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
});

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

beforeEach(() => {
  show.reset();
  rooms.made.length = 0;
  link.onMessage = null;
  link.agent = undefined;
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [] })) },
  });
});
afterEach(cleanup);

describe('Stage lifecycle', () => {
  it('two Begin presses before a render start one show', async () => {
    render(<Stage />);
    const button = screen.getByRole('button', { name: 'Begin' });
    act(() => {
      button.click();
      button.click();
    });
    await flush();
    expect(show.calls).toBe(1);
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledTimes(1);
  });

  it('leaving the page while the show is requested never leaves a room connected', async () => {
    const { unmount } = render(<Stage />);
    fireEvent.click(screen.getByRole('button', { name: 'Begin' }));
    await flush();
    expect(show.pending()).toBe(true);
    unmount();
    show.resolve(SHOW);
    await flush();
    for (const room of rooms.made) {
      expect(room.connects === 0 || room.disconnects > 0).toBe(true);
      expect(room.connected).toBe(false);
    }
  });

  it('leaving the page while the room connects disconnects it once connected', async () => {
    const { unmount } = render(<Stage />);
    fireEvent.click(screen.getByRole('button', { name: 'Begin' }));
    await flush();
    show.resolve(SHOW);
    await flush();
    const room = rooms.made.at(-1)!;
    expect(room.connects).toBe(1);
    unmount();
    room.endConnect();
    await flush();
    expect(room.connected).toBe(false);
    expect(room.disconnects).toBeGreaterThan(0);
  });

  it('leaving the table while the microphone is still opening disconnects the room', async () => {
    render(<Stage />);
    fireEvent.click(screen.getByRole('button', { name: 'Begin' }));
    await flush();
    show.resolve(SHOW);
    await flush();
    const room = rooms.made.at(-1)!;
    room.endConnect();
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Leave the table' }));
    await flush();
    room.endMic();
    await flush();
    expect(room.connected).toBe(false);
    expect(screen.getByRole('status').textContent).toBe('Thank you for playing.');
  });

  it('can begin again at once after leaving, without waiting for the old attempt', async () => {
    render(<Stage />);
    fireEvent.click(screen.getByRole('button', { name: 'Begin' }));
    await flush();
    show.resolve(SHOW);
    await flush();
    rooms.made.at(-1)!.endConnect();
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Leave the table' }));
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Begin again' }));
    await flush();
    expect(show.calls).toBe(2);
  });

  /** Begins a show, connects, and seats the magician. */
  async function seated() {
    const view = render(<Stage />);
    fireEvent.click(screen.getByRole('button', { name: 'Begin' }));
    await flush();
    show.resolve(SHOW);
    await flush();
    const room = rooms.made.at(-1)!;
    room.endConnect();
    await flush();
    room.endMic();
    await flush();
    link.agent = { identity: 'magician' };
    view.rerender(<Stage />);
    await flush();
    return { ...view, room };
  }

  const say = (event: object) =>
    act(() => link.onMessage?.({ payload: new TextEncoder().encode(JSON.stringify(event)) }));

  it('the magician leaving after the reveal ends the show and lets go of the room', async () => {
    const { rerender, room } = await seated();
    say({ type: 'reveal', card: 'QH', corrected: false });
    await flush();
    expect(screen.queryByRole('button', { name: 'Leave the table' })).not.toBeNull();
    link.agent = undefined;
    rerender(<Stage />);
    await flush();
    expect(screen.getByText('Thank you for playing.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Begin again' })).toBeTruthy();
    expect(room.connected).toBe(false);
  });

  it('the magician leaving after a bow ends the show', async () => {
    const { rerender, room } = await seated();
    say({ type: 'bow' });
    await flush();
    link.agent = undefined;
    rerender(<Stage />);
    await flush();
    expect(screen.getByText('Thank you for playing.')).toBeTruthy();
    expect(room.connected).toBe(false);
  });

  it('the room closing after the reveal ends the show too', async () => {
    const { room } = await seated();
    say({ type: 'reveal', card: 'QH', corrected: false });
    await flush();
    act(() => room.handlers.get('disconnected')?.());
    await flush();
    expect(screen.getByText('Thank you for playing.')).toBeTruthy();
  });

  it('the magician leaving mid show is a lost connection, not an ending', async () => {
    const { rerender } = await seated();
    say({ type: 'spread', step: 1, kind: 'main', cards: ['QH', '2C'] });
    await flush();
    link.agent = undefined;
    rerender(<Stage />);
    await flush();
    expect(screen.getByText('The connection to the magician was lost.')).toBeTruthy();
  });
});
