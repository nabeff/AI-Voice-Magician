import { Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { CreateShowResponse } from '@magician/contracts';
import { ShowsService } from './shows.service.js';

@Controller('shows')
export class ShowsController {
  constructor(private readonly shows: ShowsService) {}

  @Post()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  create(): Promise<CreateShowResponse> {
    return this.shows.create();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.shows.findOne(id);
  }
}
