import { BadRequestException, Body, Controller, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { AgentEvent } from '@magician/contracts';
import { AgentSecretGuard } from './agent-secret.guard.js';
import { ShowsService } from './shows.service.js';

@Controller('internal/shows')
@UseGuards(AgentSecretGuard)
export class InternalController {
  constructor(private readonly shows: ShowsService) {}

  @Post(':id/events')
  @HttpCode(204)
  async record(@Param('id') id: string, @Body() body: unknown): Promise<void> {
    const parsed = AgentEvent.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.issues);
    await this.shows.recordEvent(id, parsed.data);
  }
}
