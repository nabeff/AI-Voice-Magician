import type { DispatchMetadata } from '@magician/contracts';
import { LiveKitGateway } from '../src/livekit/livekit.gateway.js';

export class FakeLiveKitGateway extends LiveKitGateway {
  tokens: { roomName: string; identity: string }[] = [];
  dispatched: { roomName: string; metadata: DispatchMetadata }[] = [];
  failNextDispatch = false;

  async createToken(roomName: string, identity: string): Promise<string> {
    this.tokens.push({ roomName, identity });
    return `token-for-${identity}`;
  }

  async dispatchAgent(roomName: string, metadata: DispatchMetadata): Promise<void> {
    if (this.failNextDispatch) {
      this.failNextDispatch = false;
      throw new Error('dispatch failed');
    }
    this.dispatched.push({ roomName, metadata });
  }

  url(): string {
    return 'wss://fake.livekit.test';
  }
}
