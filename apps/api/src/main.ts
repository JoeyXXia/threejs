import 'reflect-metadata';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configure } from './configure';
import { WarehouseGateway } from './realtime/warehouse.gateway';
import type { Server } from 'node:http';
import { DatabaseService } from './database.service';
import { demoTaskLimit } from './demo-policy';

async function bootstrap() {
  // Both workspace dev and package start run with apps/api as cwd.
  const envPath = resolve(__dirname, '../../../.env');
  if (existsSync(envPath)) process.loadEnvFile(envPath);
  const candidate = demoTaskLimit() !== undefined;
  const port = Number(process.env.API_PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('API_PORT must be an integer between 1 and 65535');
  }
  const app = await NestFactory.create(AppModule);
  // Only enable for a private API reachable through exactly one trusted ingress.
  if (process.env.WAREHOUSE_PROXY_HOP === '1') app.getHttpAdapter().getInstance().set('trust proxy', 1);
  if (candidate) {
    try { await app.get(DatabaseService).$connect(); }
    catch (error) { await app.close(); throw error; }
  }
  configure(app);
  app.get(WarehouseGateway).attach(app.getHttpServer() as Server);
  app.enableShutdownHooks();
  await app.listen(port, process.env.API_HOST ?? '127.0.0.1');
}

bootstrap().catch((error: unknown) => {
  // Avoid printing errors that may contain connection strings or credentials.
  console.error(error instanceof Error && error.message === 'API_PORT must be an integer between 1 and 65535'
    ? error.message : 'API startup failed; check configuration and database connectivity');
  process.exitCode = 1;
});
