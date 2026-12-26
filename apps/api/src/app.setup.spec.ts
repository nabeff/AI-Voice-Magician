import { Module, type INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { configureApp } from './app.setup.js';

async function appWith(env: Record<string, string>): Promise<INestApplication> {
  @Module({ imports: [ConfigModule.forRoot({ ignoreEnvFile: true, load: [() => env] })] })
  class TestModule {}
  const moduleRef = await Test.createTestingModule({ imports: [TestModule] }).compile();
  return configureApp(moduleRef.createNestApplication());
}

function trustProxy(app: INestApplication): unknown {
  return app.getHttpAdapter().getInstance().get('trust proxy');
}

describe('configureApp', () => {
  it('trusts one proxy hop when TRUST_PROXY is 1', async () => {
    const app = await appWith({ TRUST_PROXY: '1' });
    expect(trustProxy(app)).toBe(1);
    await app.close();
  });

  it('trusts no proxy by default', async () => {
    const app = await appWith({});
    expect(trustProxy(app)).toBeFalsy();
    await app.close();
  });
});
