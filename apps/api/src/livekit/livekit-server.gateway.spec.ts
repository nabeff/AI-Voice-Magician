import { ConfigService } from '@nestjs/config';
import { AgentDispatchClient } from 'livekit-server-sdk';
import { LiveKitNotConfiguredError, LiveKitServerGateway } from './livekit-server.gateway.js';

const config = new ConfigService({
  LIVEKIT_URL: 'wss://example.livekit.cloud',
  LIVEKIT_API_KEY: 'key',
  LIVEKIT_API_SECRET: 'a-secret-that-is-long-enough-for-hs256',
});

function decode(jwt: string): Record<string, unknown> {
  const payload = jwt.split('.')[1] ?? '';
  return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
}

describe('LiveKitServerGateway', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('mints a token that joins only the given room and cannot send data', async () => {
    const gateway = new LiveKitServerGateway(config);
    const claims = decode(await gateway.createToken('show-abc', 'visitor-abc'));
    expect(claims.sub).toBe('visitor-abc');
    expect(claims.video).toEqual({
      roomJoin: true,
      room: 'show-abc',
      canPublish: true,
      canSubscribe: true,
      canPublishData: false,
    });
  });

  it('mints a token that expires after 10 minutes', async () => {
    const claims = decode(await new LiveKitServerGateway(config).createToken('show-abc', 'visitor-abc'));
    expect(Number(claims.exp) - Number(claims.nbf)).toBe(600);
  });

  it('dispatches the magician with the metadata as JSON', async () => {
    const createDispatch = vi
      .spyOn(AgentDispatchClient.prototype, 'createDispatch')
      .mockResolvedValue({} as Awaited<ReturnType<AgentDispatchClient['createDispatch']>>);
    const gateway = new LiveKitServerGateway(config);
    await gateway.dispatchAgent('show-abc', { showId: 'abc', seed: 42 });
    expect(createDispatch).toHaveBeenCalledWith('show-abc', 'magician', {
      metadata: JSON.stringify({ showId: 'abc', seed: 42 }),
    });
  });

  it('exposes the LiveKit url', () => {
    expect(new LiveKitServerGateway(config).url()).toBe('wss://example.livekit.cloud');
  });
});

describe('LiveKitServerGateway without LiveKit settings', () => {
  const empty = new ConfigService({ LIVEKIT_URL: '', LIVEKIT_API_KEY: '' });

  it('can be created, so the api still starts', () => {
    expect(() => new LiveKitServerGateway(empty)).not.toThrow();
  });

  it('refuses to mint a token and names every missing variable', async () => {
    await expect(new LiveKitServerGateway(empty).createToken('show-abc', 'visitor-abc')).rejects.toThrow(
      'LiveKit is not configured, missing LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET',
    );
  });

  it('refuses to dispatch the magician', async () => {
    const createDispatch = vi.spyOn(AgentDispatchClient.prototype, 'createDispatch');
    await expect(
      new LiveKitServerGateway(empty).dispatchAgent('show-abc', { showId: 'abc', seed: 42 }),
    ).rejects.toThrow(LiveKitNotConfiguredError);
    expect(createDispatch).not.toHaveBeenCalled();
  });

  it('names only the variables that are missing', async () => {
    const partial = new ConfigService({ LIVEKIT_URL: 'wss://example.livekit.cloud', LIVEKIT_API_KEY: 'key' });
    await expect(new LiveKitServerGateway(partial).createToken('show-abc', 'visitor-abc')).rejects.toThrow(
      'LiveKit is not configured, missing LIVEKIT_API_SECRET',
    );
  });
});
