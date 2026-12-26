import { Controller, Get } from '@nestjs/common';
import type { Stats } from '@magician/contracts';
import { ShowsService } from '../shows/shows.service.js';

@Controller('stats')
export class StatsController {
  constructor(private readonly shows: ShowsService) {}

  @Get()
  get(): Promise<Stats> {
    return this.shows.stats();
  }
}
