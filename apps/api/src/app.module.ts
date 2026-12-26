import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { HealthController } from './health.controller.js';
import { PrismaModule } from './prisma.module.js';
import { ShowsModule } from './shows/shows.module.js';
import { StatsController } from './stats/stats.controller.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env', '../../.env'] }),
    // The guard is applied per route, so this default only matters where @Throttle overrides it.
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 5 }]),
    PrismaModule,
    ShowsModule,
  ],
  controllers: [StatsController, HealthController],
})
export class AppModule {}
