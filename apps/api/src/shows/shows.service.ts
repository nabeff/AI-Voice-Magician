import { randomInt, randomUUID } from 'node:crypto';
import { BadGatewayException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { AgentEvent, CreateShowResponse, Stats } from '@magician/contracts';
import { LiveKitNotConfiguredError } from '../livekit/livekit-server.gateway.js';
import { LiveKitGateway } from '../livekit/livekit.gateway.js';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service.js';

@Injectable()
export class ShowsService {
  private readonly logger = new Logger(ShowsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly livekit: LiveKitGateway,
  ) {}

  async create(): Promise<CreateShowResponse> {
    const seed = randomInt(1, 2 ** 31);
    // The room name embeds the generated id, so the row is written in two steps inside one transaction.
    const show = await this.prisma.$transaction(async (tx) => {
      const created = await tx.show.create({ data: { roomName: `pending-${randomUUID()}`, seed } });
      return tx.show.update({
        where: { id: created.id },
        data: { roomName: `show-${created.id}` },
      });
    });

    try {
      const token = await this.livekit.createToken(show.roomName, `visitor-${show.id}`);
      await this.livekit.dispatchAgent(show.roomName, { showId: show.id, seed });
      return { showId: show.id, roomName: show.roomName, token, livekitUrl: this.livekit.url() };
    } catch (error) {
      if (error instanceof LiveKitNotConfiguredError) {
        // A setup problem, not a crash: one line that says what to set is more useful than a stack.
        this.logger.error(`Could not start show ${show.id}: ${error.message}`);
      } else {
        this.logger.error(`Could not start show ${show.id}`, error instanceof Error ? error.stack : error);
      }
      await this.prisma.show.delete({ where: { id: show.id } });
      throw new BadGatewayException('Could not start the show');
    }
  }

  // The seed drives the trick, so it never leaves the server.
  async findOne(id: string) {
    const show = await this.prisma.show.findUnique({
      where: { id },
      select: {
        id: true,
        roomName: true,
        status: true,
        revealedCard: true,
        corrected: true,
        confirmed: true,
        createdAt: true,
        endedAt: true,
        events: {
          select: { type: true, payload: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!show) throw new NotFoundException(`Show ${id} not found`);
    return show;
  }

  async recordEvent(id: string, event: AgentEvent): Promise<void> {
    const exists = await this.prisma.show.findUnique({ where: { id }, select: { id: true } });
    if (!exists) throw new NotFoundException(`Show ${id} not found`);
    const { type, ...payload } = event;
    await this.prisma.$transaction(async (tx) => {
      await tx.showEvent.create({ data: { showId: id, type, payload: payload as Prisma.InputJsonObject } });
      const now = new Date();
      switch (event.type) {
        case 'reveal':
          await tx.show.update({
            where: { id },
            data: { status: 'REVEALED', revealedCard: event.card, corrected: event.corrected, endedAt: now },
          });
          break;
        case 'fail':
          await tx.show.update({ where: { id }, data: { status: 'FAILED', endedAt: now } });
          break;
        case 'confirm':
          await tx.show.update({ where: { id }, data: { confirmed: event.correct } });
          break;
        case 'abandon':
          await tx.show.updateMany({ where: { id, status: 'STARTED' }, data: { status: 'ABANDONED', endedAt: now } });
          break;
        case 'answer':
          break;
      }
    });
  }

  async stats(): Promise<Stats> {
    const [performed, revealed, confirmed] = await this.prisma.$transaction([
      this.prisma.show.count({ where: { status: { not: 'STARTED' } } }),
      this.prisma.show.count({ where: { status: 'REVEALED' } }),
      this.prisma.show.count({ where: { confirmed: true } }),
    ]);
    const successRate = revealed === 0 ? 0 : Math.round((confirmed / revealed) * 100) / 100;
    return { performed, revealed, confirmed, successRate };
  }
}
