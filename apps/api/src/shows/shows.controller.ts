import { Controller, Get, Param, Post } from '@nestjs/common';
import type { CreateShowResponse } from '@magician/contracts';
import { ShowsService } from './shows.service.js';

@Controller('shows')
export class ShowsController {
  constructor(private readonly shows: ShowsService) {}

  @Post()
  create(): Promise<CreateShowResponse> {
    return this.shows.create();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.shows.findOne(id);
  }
}
