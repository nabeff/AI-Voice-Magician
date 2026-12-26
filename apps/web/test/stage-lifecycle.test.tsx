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

// Every Room the stage makes, with connect and the microphone held open until the test says so.
const rooms = vi.hoisted(() => {
  const made: FakeRoom[] = [];
  class FakeRoom {
    connected = false;
    connects = 0;
    disconnects = 0;
    private finishConnect: (() => void) | null = null;
    private finishMic: (() => void) | null = null;
    constructor() {
      made.push(this);
    }
    startAudio = async () => {};
    on() {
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
  useDataChannel: () => ({}),
  useVoiceAssistant: () => ({ agent: undefined, audioTrack: undefined }),
  useTrackVolume: () => 0,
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
});
