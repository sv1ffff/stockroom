// Serverless entry point.
//
// Vercel hands the function a Node request/response pair, so the Nest
// application is mounted on a plain Express instance once per cold start.
// The app is pre-compiled to dist/ by `npm run build`; this file only wires
// it up, which keeps decorator metadata intact.
require('reflect-metadata');
const express = require('express');
const { NestFactory } = require('@nestjs/core');
const { ExpressAdapter } = require('@nestjs/platform-express');
const { AppModule } = require('../dist/app.module');

let server = null;

async function bootstrap() {
  const instance = express();
  const app = await NestFactory.create(AppModule, new ExpressAdapter(instance), {
    logger: ['error', 'warn'],
  });
  app.enableCors({ origin: true, credentials: true });
  await app.init();
  return instance;
}

module.exports = async function handler(req, res) {
  if (!server) server = await bootstrap();
  return server(req, res);
};
