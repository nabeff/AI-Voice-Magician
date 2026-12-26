import { randomInt, randomUUID } from 'node:crypto';
import { BadGatewayException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { AgentEvent, CreateShowResponse, Stats } from '@magician/contracts';
import { LiveKitNotConfiguredError } from '../livekit/livekit-server.gateway.js';
import { LiveKitGateway } from '../livekit/livekit.gateway.js';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service.js';

/** A show still STARTED after this long was never ended by a magician (it never arrived, or crashed). */
export const STALE_SHOW_MS = 10 * 60_000;

@Injectable()
export class ShowsService {
  private readonly logger = new Logger(ShowsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly livekit: LiveKitGateway,
  ) {}

  async create(): Promise<CreateShowResponse> {
    await this.abandonStale();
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
            // A fresh attempt reveals again, so the confirm of an earlier reveal no longer applies.
            data: { status: 'REVEALED', revealedCard: event.card, corrected: event.corrected, confirmed: null, endedAt: now },
          });
          break;
        case 'fail':
          await tx.show.update({ where: { id }, data: { status: 'FAILED', endedAt: now } });
          break;
        case 'confirm':
          // Only a reveal on show can be confirmed. A wrong card fails the show.
          await tx.show.updateMany({
            where: { id, status: 'REVEALED' },
            data: event.correct ? { confirmed: true } : { confirmed: false, status: 'FAILED' },
          });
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
    await this.abandonStale();
    // A show counts as revealed once the magician named a card, even if the visitor said it was wrong.
    const [performed, revealed, confirmed] = await this.prisma.$transaction([
      this.prisma.show.count({ where: { status: { not: 'STARTED' } } }),
      this.prisma.show.count({ where: { revealedCard: { not: null } } }),
      this.prisma.show.count({ where: { confirmed: true } }),
    ]);
    const successRate = revealed === 0 ? 0 : Math.round((confirmed / revealed) * 100) / 100;
    return { performed, revealed, confirmed, successRate };
  }

  /** One UPDATE, run lazily before a show starts and before stats, so no row stays STARTED forever. */
  private async abandonStale(): Promise<void> {
    await this.prisma.show.updateMany({
      where: { status: 'STARTED', createdAt: { lt: new Date(Date.now() - STALE_SHOW_MS) } },
      data: { status: 'ABANDONED', endedAt: new Date() },
    });
  }
}
