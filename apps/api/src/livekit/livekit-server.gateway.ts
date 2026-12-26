import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AccessToken, AgentDispatchClient } from 'livekit-server-sdk';
import { AGENT_NAME, type DispatchMetadata } from '@magician/contracts';
import { LiveKitGateway } from './livekit.gateway.js';

const REQUIRED = ['LIVEKIT_URL', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET'] as const;

/** How long a visitor token can be used to join. */
const TOKEN_TTL = '10m';

interface LiveKitSettings {
  url: string;
  apiKey: string;
  apiSecret: string;
}

export class LiveKitNotConfiguredError extends Error {
  constructor(readonly missing: readonly string[]) {
    super(`LiveKit is not configured, missing ${missing.join(', ')}`);
    this.name = 'LiveKitNotConfiguredError';
  }
}

// Settings are read when a show starts, not at boot, so the api and its health check run without LiveKit.
@Injectable()
export class LiveKitServerGateway extends LiveKitGateway {
  private dispatch?: AgentDispatchClient;

  constructor(private readonly config: ConfigService) {
    super();
  }

  async createToken(roomName: string, identity: string): Promise<string> {
    const { apiKey, apiSecret } = this.settings();
    // Long enough to join, short enough to be worthless once the show is over. The visitor only sends audio.
    const token = new AccessToken(apiKey, apiSecret, { identity, ttl: TOKEN_TTL });
    token.addGrant({
      roomJoin: true,
      room: roomName,
      canPublish: true,
      canSubscribe: true,
      canPublishData: false,
    });
    return token.toJwt();
  }

  async dispatchAgent(roomName: string, metadata: DispatchMetadata): Promise<void> {
    const { url, apiKey, apiSecret } = this.settings();
    this.dispatch ??= new AgentDispatchClient(url, apiKey, apiSecret);
    await this.dispatch.createDispatch(roomName, AGENT_NAME, {
      metadata: JSON.stringify(metadata),
    });
  }

  url(): string {
    return this.settings().url;
  }

  private settings(): LiveKitSettings {
    const values = REQUIRED.map((name) => this.config.get<string>(name) ?? '');
    const missing = REQUIRED.filter((_, i) => values[i] === '');
    if (missing.length > 0) throw new LiveKitNotConfiguredError(missing);
    const [url = '', apiKey = '', apiSecret = ''] = values;
    return { url, apiKey, apiSecret };
  }
}
