import { Module } from '@nestjs/common';
import { LiveKitServerGateway } from './livekit-server.gateway.js';
import { LiveKitGateway } from './livekit.gateway.js';

@Module({
  providers: [{ provide: LiveKitGateway, useClass: LiveKitServerGateway }],
  exports: [LiveKitGateway],
})
export class LiveKitModule {}
