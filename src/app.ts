import { type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { env } from './lib/config/env';

/**
 * Builds the Nest application without listening or registering signal handlers.
 * Reusable by server.ts and by e2e tests / alternative runners.
 *
 * Mapping from the Express app.ts:
 * - `app.set('query parser', 'extended')` → `app.set('query parser', 'extended')` (same call on Nest app)
 * - `app.use(express.json({ limit: '10mb' }))` → bodyParser: false + express.json here
 * - `app.use(cookieParser())` → app.use(cookieParser()) (current auth is Bearer JWT, no cookies)
 * - `app.use(helmet())` → app.use(helmet())
 * - `app.use(correlationId)` → CorrelationMiddleware in AppModule.configure()
 * - `app.use('/api', routes)` → AppModule.imports + @Controller decorators (optional app.setGlobalPrefix('api'))
 * - `app.use(errorHandler)` → APP_FILTER → GlobalExceptionFilter in CoreContainerModule
 */
export async function createApp(): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule, {
    logger: false,
    bodyParser: false,
  });

  (app.getHttpAdapter().getInstance() as express.Express).set('query parser', 'extended');
  app.use(helmet());
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());
  app.enableCors({ origin: env.cors.origins });

  // Uncomment if you want /api/v1/... (would also require updating the REST contract docs).
  // app.setGlobalPrefix('api');

  return app;
}
