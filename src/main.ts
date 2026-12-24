import 'dotenv/config';

import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import passport from 'passport';
import { AppModule } from './app-module';
import { DatabaseExceptionFilter } from './common/filters/database-exception.filter';
import { ValidationExceptionFilter } from './common/filters/validation-exception.filter';
import { buildCorsOptions } from './constants/cors-constants';
import { buildHelmetCspDirectives } from './constants/helmet-csp-constants';
import { HTTP_HOST, HTTP_PORT } from './constants/server-constants';
import { SWAGGER_UI_PATH } from './constants/swagger-constants';
import { assertRequiredEnv } from './validate-env';
import { isSwaggerEnabled, setupSwagger } from './swagger/swagger-setup';

import { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'path';
import { LogStoreService } from './ops/logs/log-store.service';
import { ProductionFileLogger } from './ops/logs/production-file-logger';

assertRequiredEnv();

async function bootstrap(): Promise<void> {
  const fileLogger = new ProductionFileLogger(new LogStoreService());
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: fileLogger,
  });
  app.useStaticAssets(join(__dirname, '..', 'assets'), {
    prefix: '/api/assets/',
    setHeaders: (res) => {
      res.set('Access-Control-Allow-Origin', '*');
    }
  });
  app.set('trust proxy', 1);
  const swaggerDocsPath = `/api/${SWAGGER_UI_PATH}`;
  const swaggerOn = isSwaggerEnabled();
  app.use((req: Request, res: Response, next: NextFunction) => {
    const allowInlineScripts = swaggerOn && req.path.startsWith(swaggerDocsPath);
    helmet({
      // Static assets under /api/assets are served to the SPA via the /api proxy (prod) or Vite proxy (dev).
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: {
        directives: buildHelmetCspDirectives(allowInlineScripts),
      },
    })(req, res, next);
  });
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: false }));
  app.use(cookieParser());
  app.use(passport.initialize());
  app.enableCors(buildCorsOptions());
  app.setGlobalPrefix('api');
  app.useGlobalFilters(new DatabaseExceptionFilter(), new ValidationExceptionFilter());
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  setupSwagger(app);
  await app.listen(HTTP_PORT, HTTP_HOST);
}

bootstrap().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
