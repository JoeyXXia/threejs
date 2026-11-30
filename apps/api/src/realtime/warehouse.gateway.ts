import { HttpException, Inject, Injectable, Logger, NotFoundException, OnModuleDestroy } from '@nestjs/common';
import { Server, type Socket } from 'socket.io';
import type { Server as HttpServer } from 'node:http';
import { realtimeSubscribeSchema, warehouseSocketPath, type RealtimeAck } from '@warehouse-twin/contracts';
import { AuthService } from '../auth/auth.service';
import { webOrigins } from '../configure';
import { DatabaseService } from '../database.service';
import type { Prisma } from '@warehouse-twin/database';
import type { WarehouseScope } from '../warehouse-state';
import { projectTelemetry } from './telemetry';

type Subscription = { scope: WarehouseScope; after: number; telemetry: boolean; resumed: boolean };
type Connection = { opened: number; busy: boolean; awaitingAck?: boolean; checking?: boolean; subscription?: Subscription };
const period = 250;

@Injectable()
export class WarehouseGateway implements OnModuleDestroy {
  private readonly logger = new Logger(WarehouseGateway.name);
  private observe(scope: WarehouseScope, status: string, after: number, dbMs: number, through?: number) {
    if (process.env.WAREHOUSE_OPS_LOG === '1')
      this.logger.log(JSON.stringify({ event: 'warehouse.socket', ...scope, status, after, through, dbMs }));
  }
  private io?: Server;
  private timer?: NodeJS.Timeout;
  private readonly connections = new Map<Socket, Connection>();
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService, @Inject(AuthService) private readonly auth: AuthService) {}

  attach(http: HttpServer) {
    const origins = webOrigins();
    const io = new Server(http, {
      path: warehouseSocketPath, transports: ['websocket'], maxHttpBufferSize: 8192,
      allowRequest: (req, done) => {
        done(null, typeof req.headers.origin === 'string' && origins.has(req.headers.origin) && io.engine.clientsCount < 64);
      },
    });
    this.io = io;
    io.use(async (socket, next) => {
      try { await this.auth.identity(socket.request.headers.cookie); next(); }
      catch (error) { next(new Error(error instanceof HttpException && error.getStatus() === 401 ? 'UNAUTHORIZED' : 'UNAVAILABLE')); }
    });
    io.on('connection', (socket) => {
      const state: Connection = { opened: Date.now(), busy: false };
      this.connections.set(socket, state);
      socket.once('disconnect', () => this.connections.delete(socket));
      socket.on('warehouse:subscribe', (input: unknown, reply: unknown) => {
        if (typeof reply === 'function') void this.subscribe(socket, state, input, reply as (ack: RealtimeAck) => void);
      });
    });
    this.timer = setInterval(() => {
      for (const [socket, state] of this.connections) {
        if (state.awaitingAck && state.subscription && !state.checking) void this.recheck(socket, state, state.subscription.scope);
        if (state.busy) continue;
        if (state.subscription) void this.relay(socket, state, state.subscription);
        else if (Date.now() - state.opened > 10000) socket.disconnect(true);
      }
    }, period);
    this.timer.unref();
  }

  private async authorize(tx: Prisma.TransactionClient, socket: Socket, scope: WarehouseScope) {
    const { userId } = await this.auth.identity(socket.request.headers.cookie, tx);
    const access = await tx.warehouseAccess.findUnique({
      where: { userId_spaceId_warehouseId: { userId, ...scope } }, select: { role: true },
    });
    if (!access) throw new NotFoundException();
  }

  private revoke(socket: Socket, error: unknown) {
    if (socket.connected && error instanceof HttpException && [401, 404].includes(error.getStatus())) {
      socket.emit('warehouse:revoked', error.getStatus());
      socket.disconnect(true);
    }
  }

  private async recheck(socket: Socket, state: Connection, scope: WarehouseScope) {
    state.checking = true;
    try { await this.db.$transaction((tx) => this.authorize(tx, socket, scope), { isolationLevel: 'RepeatableRead' }); }
    catch (error) { this.revoke(socket, error); }
    finally { state.checking = false; }
  }

  private async subscribe(socket: Socket, state: Connection, input: unknown, reply: (ack: RealtimeAck) => void) {
    const parsed = realtimeSubscribeSchema.safeParse(input);
    if (!parsed.success) { reply({ ok: false, code: 'BAD_REQUEST' }); return; }
    if (state.busy || state.subscription) { reply({ ok: false, code: 'BUSY' }); return; }
    const scope = { spaceId: parsed.data.spaceId.toLowerCase(), warehouseId: parsed.data.warehouseId.toLowerCase() };
    state.busy = true;
    const started = performance.now();
    try {
      const result = await this.db.$transaction(async (tx) => {
        await this.authorize(tx, socket, scope);
        const runtime = await tx.warehouseRuntime.findUnique({ where: { spaceId_warehouseId: scope }, select: { seq: true } });
        const watermark = runtime?.seq ?? 0;
        const after = parsed.data.after ?? watermark;
        if (after > watermark) return { ok: false, code: 'CURSOR_AHEAD' } as const;
        if (after < watermark && !await tx.warehouseEvent.findUnique({
          where: { warehouseId_seq: { warehouseId: scope.warehouseId, seq: after + 1 } }, select: { seq: true },
        })) return { ok: false, code: 'CURSOR_EXPIRED' } as const;
        return { ok: true, after } as const;
      }, { isolationLevel: 'RepeatableRead' });
      const dbMs = Math.round(performance.now() - started);
      if (!result.ok) { this.observe(scope, result.code, parsed.data.after ?? 0, dbMs); reply(result); return; }
      if (!socket.connected) return;
      // The room name never comes from the client. A room is not a permission check.
      await socket.join(`warehouse:${scope.spaceId}:${scope.warehouseId}`);
      if (!socket.connected) return;
      reply(result);
      state.subscription = { scope, after: result.after, telemetry: parsed.data.telemetry === true, resumed: parsed.data.after !== undefined };
      this.observe(scope, state.subscription.resumed ? 'resume' : 'fresh', result.after, dbMs);
    } catch (error) {
      const status = error instanceof HttpException ? error.getStatus() : 500;
      reply({ ok: false, code: status === 401 ? 'UNAUTHORIZED' : status === 404 ? 'NOT_FOUND' : 'UNAVAILABLE' });
    } finally { state.busy = false; }
  }

  private async relay(socket: Socket, state: Connection, subscription: Subscription) {
    state.busy = true;
    const { scope, after } = subscription;
    const started = performance.now();
    try {
      const events = await this.db.$transaction(async (tx) => {
        // Check session and grants in the same MVCC snapshot as the event page.
        await this.authorize(tx, socket, scope);
        const watermark = (await tx.warehouseRuntime.findUnique({ where: { spaceId_warehouseId: scope }, select: { seq: true } }))?.seq ?? 0;
        const page = await tx.warehouseEvent.findMany({
          where: { ...scope, seq: { gt: after } }, orderBy: { seq: 'asc' }, take: 100,
          select: { seq: true, version: true, epoch: true, tick: true, kind: true, payload: true, createdAt: true },
        });
        return after > watermark || (after < watermark && page[0]?.seq !== after + 1) ? null : page;
      }, { isolationLevel: 'RepeatableRead' });
      if (!socket.connected) return;
      const dbMs = Math.round(performance.now() - started);
      if (!events) { this.observe(scope, 'reset', after, dbMs); socket.emit('warehouse:reset'); socket.disconnect(true); return; }
      if (events.length === 0) return;
      // One in-flight page per subscription. A slow peer cannot queue unlimited pages.
      const page = events.map((event) => ({ ...event, createdAt: event.createdAt.toISOString() }));
      state.awaitingAck = true;
      const handled = await socket.timeout(4000).emitWithAck('warehouse:events', {
        ...scope, ...(subscription.telemetry ? projectTelemetry(page) : { events: page }),
      }).catch(() => false);
      if (handled !== true) { this.observe(scope, 'unacked', after, dbMs, events.at(-1)!.seq); socket.disconnect(true); }
      else {
        subscription.after = events.at(-1)!.seq;
        if (subscription.resumed) { this.observe(scope, 'resume-page-acked', after, dbMs, subscription.after); subscription.resumed = false; }
      }
    } catch (error) {
      this.revoke(socket, error);
      // A transient read error keeps the cursor; the next sweep tries the same page.
    } finally { state.busy = false; state.awaitingAck = false; }
  }

  onModuleDestroy() {
    clearInterval(this.timer);
    this.io?.disconnectSockets(true);
    this.io?.engine.close(); // Nest owns the HTTP listener.
    this.connections.clear();
  }
}
