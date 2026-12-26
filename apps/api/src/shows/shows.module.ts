import { Module } from '@nestjs/common';
import { LiveKitModule } from '../livekit/livekit.module.js';
import { ShowsController } from './shows.controller.js';
import { ShowsService } from './shows.service.js';

@Module({
  imports: [LiveKitModule],
  controllers: [ShowsController],
  providers: [ShowsService],
})
export class ShowsModule {}
