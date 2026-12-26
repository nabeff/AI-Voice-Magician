import type { DispatchMetadata } from '@magician/contracts';

export abstract class LiveKitGateway {
  abstract createToken(roomName: string, identity: string): Promise<string>;
  abstract dispatchAgent(roomName: string, metadata: DispatchMetadata): Promise<void>;
  abstract url(): string;
}
