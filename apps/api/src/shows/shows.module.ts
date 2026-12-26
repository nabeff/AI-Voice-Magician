import { Module } from '@nestjs/common';
import { LiveKitModule } from '../livekit/livekit.module.js';
import { InternalController } from './internal.controller.js';
import { ShowsController } from './shows.controller.js';
import { ShowsService } from './shows.service.js';

@Module({
  imports: [LiveKitModule],
  controllers: [ShowsController, InternalController],
  providers: [ShowsService],
  exports: [ShowsService],
})
export class ShowsModule {}
