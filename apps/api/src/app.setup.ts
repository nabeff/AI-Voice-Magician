import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export function configureApp(app: INestApplication): INestApplication {
  const config = app.get(ConfigService);
  // Behind a reverse proxy, trust one hop so the throttler sees the visitor's address, not the proxy's.
  if (config.get<string>('TRUST_PROXY') === '1') {
    app.getHttpAdapter().getInstance().set('trust proxy', 1);
  }
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.enableCors({ origin: config.get<string>('WEB_ORIGIN') || 'http://localhost:3000' });
  return app;
}
