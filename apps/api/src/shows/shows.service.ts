import { randomInt, randomUUID } from 'node:crypto';
import { BadGatewayException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { CreateShowResponse } from '@magician/contracts';
import { LiveKitGateway } from '../livekit/livekit.gateway.js';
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
      this.logger.error(`Could not start show ${show.id}`, error instanceof Error ? error.stack : error);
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
}
