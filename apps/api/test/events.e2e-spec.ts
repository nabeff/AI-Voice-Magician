import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { AgentEvent } from '@magician/contracts';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { LiveKitGateway } from '../src/livekit/livekit.gateway.js';
import { PrismaService } from '../src/prisma.service.js';
import { FakeLiveKitGateway } from './fake-livekit.gateway.js';
import { E2E_DATABASE_URL } from './global-setup.js';

process.env.DATABASE_URL = E2E_DATABASE_URL;
const SECRET = 'test-agent-secret';

describe('Agent events, stats and limits (e2e)', () => {
  let app: INestApplication<App>;
  let server: App;
  let id: string;
  const prisma = new PrismaClient();

  const send = (showId: string, body: AgentEvent) =>
    request(server).post(`/internal/shows/${showId}/events`).set('x-agent-secret', SECRET).send(body).expect(204);

  async function boot() {
    process.env.AGENT_SECRET = SECRET;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(LiveKitGateway)
      .useValue(new FakeLiveKitGateway())
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    server = app.getHttpServer();
  }

  beforeEach(async () => {
    await prisma.showEvent.deleteMany();
    await prisma.show.deleteMany();
    await boot();
    id = (await prisma.show.create({ data: { roomName: `r-${Date.now()}-${Math.random()}`, seed: 7 } })).id;
  });

  afterEach(async () => {
    await app.close();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('rejects events without the agent secret', () =>
    request(server).post(`/internal/shows/${id}/events`).send({ type: 'fail' }).expect(401));

  it('rejects a wrong agent secret', () =>
    request(server).post(`/internal/shows/${id}/events`).set('x-agent-secret', 'nope').send({ type: 'fail' }).expect(401));

  it('rejects every request when AGENT_SECRET is empty', async () => {
    await app.close();
    process.env.AGENT_SECRET = '';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(LiveKitGateway)
      .useValue(new FakeLiveKitGateway())
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    server = app.getHttpServer();
    await request(server).post(`/internal/shows/${id}/events`).set('x-agent-secret', '').send({ type: 'fail' }).expect(401);
  });

  it('rejects malformed events', () =>
    request(server).post(`/internal/shows/${id}/events`).set('x-agent-secret', SECRET).send({ type: 'reveal' }).expect(400));

  it('returns 404 for an unknown show', () =>
    request(server).post('/internal/shows/nope/events').set('x-agent-secret', SECRET).send({ type: 'fail' }).expect(404));

  it('a reveal then a confirm updates the show and the stats', async () => {
    await send(id, { type: 'reveal', card: 'QH', corrected: true });
    await send(id, { type: 'confirm', correct: true });
    const show = await prisma.show.findUniqueOrThrow({ where: { id } });
    expect(show).toMatchObject({ status: 'REVEALED', revealedCard: 'QH', corrected: true, confirmed: true });
    expect(show.endedAt).not.toBeNull();
    expect((await request(server).get('/stats')).body).toEqual({ performed: 1, revealed: 1, confirmed: 1, successRate: 1 });
  });

  it('stores an event row for every event', async () => {
    await send(id, { type: 'answer', step: 1, kind: 'main', inSpread: true });
    await send(id, { type: 'fail' });
    const events = await prisma.showEvent.findMany({ where: { showId: id }, orderBy: { createdAt: 'asc' } });
    expect(events.map((e) => e.type)).toEqual(['answer', 'fail']);
    expect(events[0]?.payload).toMatchObject({ step: 1, kind: 'main', inSpread: true });
    const show = await prisma.show.findUniqueOrThrow({ where: { id } });
    expect(show.status).toBe('FAILED');
    expect(show.endedAt).not.toBeNull();
  });

  it('a confirm of false fails the show, and it still counts as a reveal that was not confirmed', async () => {
    await send(id, { type: 'reveal', card: 'QH', corrected: false });
    await send(id, { type: 'confirm', correct: false });
    const show = await prisma.show.findUniqueOrThrow({ where: { id } });
    expect(show).toMatchObject({ status: 'FAILED', revealedCard: 'QH', confirmed: false });
    expect((await request(server).get('/stats')).body).toEqual({ performed: 1, revealed: 1, confirmed: 0, successRate: 0 });
  });

  it('a confirm only applies to a show showing its reveal', async () => {
    await send(id, { type: 'confirm', correct: true });
    expect((await prisma.show.findUniqueOrThrow({ where: { id } })).confirmed).toBeNull();
    await send(id, { type: 'fail' });
    await send(id, { type: 'confirm', correct: true });
    expect((await prisma.show.findUniqueOrThrow({ where: { id } })).confirmed).toBeNull();
    expect((await request(server).get('/stats')).body).toEqual({ performed: 1, revealed: 0, confirmed: 0, successRate: 0 });
  });

  it('the fresh attempt after a wrong card reveals again and is confirmed on its own', async () => {
    await send(id, { type: 'reveal', card: 'QH', corrected: false });
    await send(id, { type: 'confirm', correct: false });
    await send(id, { type: 'reveal', card: 'AS', corrected: false });
    expect(await prisma.show.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: 'REVEALED',
      revealedCard: 'AS',
      confirmed: null,
    });
    await send(id, { type: 'confirm', correct: true });
    expect((await prisma.show.findUniqueOrThrow({ where: { id } })).confirmed).toBe(true);
    expect((await request(server).get('/stats')).body).toEqual({ performed: 1, revealed: 1, confirmed: 1, successRate: 1 });
  });

  it('GET /stats first marks shows left STARTED for over 10 minutes as ABANDONED', async () => {
    const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000);
    await prisma.show.update({ where: { id }, data: { createdAt: minutesAgo(11) } });
    const recent = await prisma.show.create({ data: { roomName: `recent-${Date.now()}`, seed: 1, createdAt: minutesAgo(9) } });
    expect((await request(server).get('/stats')).body).toMatchObject({ performed: 1 });
    const stale = await prisma.show.findUniqueOrThrow({ where: { id } });
    expect(stale.status).toBe('ABANDONED');
    expect(stale.endedAt).not.toBeNull();
    expect((await prisma.show.findUniqueOrThrow({ where: { id: recent.id } })).status).toBe('STARTED');
  });

  it('POST /shows also marks shows left STARTED for over 10 minutes as ABANDONED', async () => {
    await prisma.show.update({ where: { id }, data: { createdAt: new Date(Date.now() - 11 * 60_000) } });
    await request(server).post('/shows').expect(201);
    expect((await prisma.show.findUniqueOrThrow({ where: { id } })).status).toBe('ABANDONED');
  });

  it('abandon applies to a show still running', async () => {
    await send(id, { type: 'abandon' });
    const show = await prisma.show.findUniqueOrThrow({ where: { id } });
    expect(show.status).toBe('ABANDONED');
    expect(show.endedAt).not.toBeNull();
  });

  it('abandon only applies to a show still running', async () => {
    await send(id, { type: 'reveal', card: 'QH', corrected: false });
    await send(id, { type: 'abandon' });
    expect((await prisma.show.findUniqueOrThrow({ where: { id } })).status).toBe('REVEALED');
  });

  it('stats are zero with no shows and round to two decimals', async () => {
    expect((await request(server).get('/stats')).body).toEqual({ performed: 0, revealed: 0, confirmed: 0, successRate: 0 });
    const ids = [id];
    for (let i = 0; i < 2; i++) {
      ids.push((await prisma.show.create({ data: { roomName: `x-${i}-${Date.now()}`, seed: i } })).id);
    }
    for (const s of ids) await send(s, { type: 'reveal', card: 'AS', corrected: false });
    await send(ids[0]!, { type: 'confirm', correct: true });
    expect((await request(server).get('/stats')).body).toEqual({ performed: 3, revealed: 3, confirmed: 1, successRate: 0.33 });
  });

  it('GET /health answers ok', async () => {
    expect((await request(server).get('/health').expect(200)).body).toEqual({ ok: true });
  });

  it('GET /health answers 503 when the database is down', async () => {
    const prismaService = app.get(PrismaService);
    vi.spyOn(prismaService, '$queryRaw').mockRejectedValueOnce(new Error('down'));
    await request(server).get('/health').expect(503);
  });

  it('the sixth POST /shows in a minute is refused', async () => {
    for (let i = 0; i < 5; i++) await request(server).post('/shows').expect(201);
    await request(server).post('/shows').expect(429);
  });
});
