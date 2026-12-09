import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DatabaseService } from '../database.service';
import { TransportService } from '../transport/transport.service';
import { PutawayService } from '../transport/putaway.service';
import { FleetService } from './fleet.service';
import { SimulationService } from './simulation.service';

@Module({ providers: [DatabaseService, TransportService, PutawayService, FleetService, SimulationService] })
class SimulatorModule {}

async function run() {
  if (!process.env.DATABASE_URL || process.env.WAREHOUSE_RUNNER_ENABLED !== 'true') throw new Error('Invalid simulator configuration');
  const app = await NestFactory.createApplicationContext(SimulatorModule);
  try {
    await app.get(DatabaseService).$connect();
    app.enableShutdownHooks();
  } catch (error) { await app.close(); throw error; }
}

run().catch(() => { console.error('Simulator startup failed; check database and runner configuration'); process.exitCode = 1; });
