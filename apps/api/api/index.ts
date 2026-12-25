import 'reflect-metadata';
import type { IncomingMessage, ServerResponse } from 'http';
import express from 'express';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import { AppModule } from '../src/app.module';

type RequestHandler = (req: IncomingMessage, res: ServerResponse) => void;

let server: RequestHandler | null = null;

/**
 * Serverless entry point. Vercel hands us a Node request/response pair, so the
 * Nest application is mounted on a plain Express instance once per cold start.
 * Same modules, guards, resolvers and Prisma transactions as `dist/main.js`.
 */
async function bootstrap(): Promise<RequestHandler> {
  const instance = express();
  const app = await NestFactory.create(AppModule, new ExpressAdapter(instance), {
    logger: ['error', 'warn'],
  });
  app.enableCors({ origin: true, credentials: true });
  await app.init();
  return instance as unknown as RequestHandler;
}

export default async function vercel(req: IncomingMessage, res: ServerResponse) {
  if (!server) server = await bootstrap();
  return server(req, res);
}
