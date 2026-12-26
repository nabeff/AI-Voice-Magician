import { Logger, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { E2E_DATABASE_URL } from './global-setup.js';

process.env.DATABASE_URL = E2E_DATABASE_URL;

const LIVEKIT_VARIABLES = ['LIVEKIT_URL', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET'] as const;

// The real LiveKit gateway is used here, with every LiveKit variable blank.
describe('Without LiveKit settings (e2e)', () => {
  let app: INestApplication<App>;
  const saved = new Map<string, string | undefined>();
  const prisma = new PrismaClient();

  beforeAll(async () => {
    for (const name of LIVEKIT_VARIABLES) {
      saved.set(name, process.env[name]);
      process.env[name] = '';
    }
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
    for (const [name, value] of saved) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('starts and answers the health check', () =>
    request(app.getHttpServer()).get('/health').expect(200, { ok: true }));

  it('POST /shows answers 502 with one log line naming the missing variables', async () => {
    const logged = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const before = await prisma.show.count();

    await request(app.getHttpServer()).post('/shows').expect(502);

    expect(logged).toHaveBeenCalledTimes(1);
    const [message, ...rest] = logged.mock.calls[0] ?? [];
    expect(message).toMatch(/^Could not start show \S+: LiveKit is not configured, missing LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET$/);
    expect(rest).toEqual([]);
    expect(await prisma.show.count()).toBe(before);
  });
});
