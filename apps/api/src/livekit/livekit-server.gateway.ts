import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AccessToken, AgentDispatchClient } from 'livekit-server-sdk';
import { AGENT_NAME, type DispatchMetadata } from '@magician/contracts';
import { LiveKitGateway } from './livekit.gateway.js';

@Injectable()
export class LiveKitServerGateway extends LiveKitGateway {
  private readonly livekitUrl: string;
  private readonly apiKey: string;
  private readonly apiSecret: string;
  private readonly dispatch: AgentDispatchClient;

  constructor(config: ConfigService) {
    super();
    this.livekitUrl = config.getOrThrow<string>('LIVEKIT_URL');
    this.apiKey = config.getOrThrow<string>('LIVEKIT_API_KEY');
    this.apiSecret = config.getOrThrow<string>('LIVEKIT_API_SECRET');
    this.dispatch = new AgentDispatchClient(this.livekitUrl, this.apiKey, this.apiSecret);
  }

  async createToken(roomName: string, identity: string): Promise<string> {
    const token = new AccessToken(this.apiKey, this.apiSecret, { identity });
    token.addGrant({
      roomJoin: true,
      room: roomName,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });
    return token.toJwt();
  }

  async dispatchAgent(roomName: string, metadata: DispatchMetadata): Promise<void> {
    await this.dispatch.createDispatch(roomName, AGENT_NAME, {
      metadata: JSON.stringify(metadata),
    });
  }

  url(): string {
    return this.livekitUrl;
  }
}
