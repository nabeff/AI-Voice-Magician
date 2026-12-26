import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { CreateShowResponse } from '@magician/contracts';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { LiveKitGateway } from '../src/livekit/livekit.gateway.js';
import { FakeLiveKitGateway } from './fake-livekit.gateway.js';
import { E2E_DATABASE_URL } from './global-setup.js';

process.env.DATABASE_URL = E2E_DATABASE_URL;

describe('Shows (e2e)', () => {
  let app: INestApplication<App>;
  let fake: FakeLiveKitGateway;
  const prisma = new PrismaClient();

  beforeEach(async () => {
    await prisma.showEvent.deleteMany();
    await prisma.show.deleteMany();
    fake = new FakeLiveKitGateway();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(LiveKitGateway)
      .useValue(fake)
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('POST /shows creates a show, mints a token and dispatches the magician', async () => {
    const res = await request(app.getHttpServer()).post('/shows').expect(201);
    expect(CreateShowResponse.parse(res.body).roomName).toBe(`show-${res.body.showId}`);
    expect(res.body.token).toBe(`token-for-visitor-${res.body.showId}`);
    expect(res.body.livekitUrl).toBe('wss://fake.livekit.test');
    expect(fake.tokens).toEqual([{ roomName: res.body.roomName, identity: `visitor-${res.body.showId}` }]);
    expect(fake.dispatched).toEqual([
      { roomName: res.body.roomName, metadata: { showId: res.body.showId, seed: expect.any(Number) } },
    ]);
    const row = await prisma.show.findUnique({ where: { id: res.body.showId } });
    expect(row?.status).toBe('STARTED');
    expect(row?.seed).toBe(fake.dispatched[0]?.metadata.seed);
  });

  it('GET /shows/:id returns the show with its events in order', async () => {
    const created = await request(app.getHttpServer()).post('/shows').expect(201);
    const showId: string = created.body.showId;
    const t0 = Date.now();
    await prisma.showEvent.create({
      data: { showId, type: 'reveal', payload: { card: 'QH' }, createdAt: new Date(t0 + 2000) },
    });
    await prisma.showEvent.create({
      data: { showId, type: 'answer', payload: { step: 1 }, createdAt: new Date(t0 + 1000) },
    });

    const res = await request(app.getHttpServer()).get(`/shows/${showId}`).expect(200);
    expect(res.body.id).toBe(showId);
    expect(res.body.status).toBe('STARTED');
    expect(res.body.events.map((e: { type: string }) => e.type)).toEqual(['answer', 'reveal']);
    expect(res.body).not.toHaveProperty('seed');
    expect(Object.keys(res.body).sort()).toEqual(
      ['confirmed', 'corrected', 'createdAt', 'endedAt', 'events', 'id', 'revealedCard', 'roomName', 'status'],
    );
    expect(Object.keys(res.body.events[0]).sort()).toEqual(['createdAt', 'payload', 'type']);
  });

  it('GET /shows/:id returns 404 for an unknown show', () =>
    request(app.getHttpServer()).get('/shows/nope').expect(404));

  it('a failed dispatch does not leave a STARTED show behind', async () => {
    fake.failNextDispatch = true;
    await request(app.getHttpServer()).post('/shows').expect(502);
    expect(await prisma.show.count({ where: { status: 'STARTED' } })).toBe(0);
  });
});
