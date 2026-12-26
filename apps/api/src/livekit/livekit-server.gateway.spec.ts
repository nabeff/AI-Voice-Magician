import { ConfigService } from '@nestjs/config';
import { AgentDispatchClient } from 'livekit-server-sdk';
import { LiveKitServerGateway } from './livekit-server.gateway.js';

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

  it('mints a token that joins only the given room', async () => {
    const gateway = new LiveKitServerGateway(config);
    const claims = decode(await gateway.createToken('show-abc', 'visitor-abc'));
    expect(claims.sub).toBe('visitor-abc');
    expect(claims.video).toEqual({
      roomJoin: true,
      room: 'show-abc',
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });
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
