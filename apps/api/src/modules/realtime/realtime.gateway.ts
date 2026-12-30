import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import Redis from 'ioredis';
import { createAdapter } from '@socket.io/redis-adapter';
import { RedisService } from '../../database/redis.service';

interface SocketUser {
  id: string;
  email: string;
  role: string;
}

function allowedOrigins(): string[] {
  return (process.env.WEB_ORIGIN ?? 'http://localhost:3000')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}

@WebSocketGateway({
  namespace: '/realtime',
  cors: {
    origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
      if (!origin || allowedOrigins().includes(origin)) return callback(null, true);
      return callback(new Error('Origin not allowed'));
    },
    credentials: true,
  },
})
export class RealtimeGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private adapterClients: Redis[] = [];

  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly redis: RedisService,
  ) {}

  afterInit(server: Server): void {
    const url = this.config.get<string>('REDIS_URL');
    if (!url) return;
    try {
      const pub = new Redis(url, { lazyConnect: true, maxRetriesPerRequest: null });
      const sub = pub.duplicate();
      pub.on('error', () => undefined);
      sub.on('error', () => undefined);
      void pub
        .connect()
        .then(() => sub.connect())
        .then(() => {
          server.adapter(createAdapter(pub, sub));
          this.adapterClients = [pub, sub];
        })
        .catch(() => undefined);
    } catch {
      // Single-instance mode
    }
  }

  handleConnection(client: Socket): void {
    client.data.user = null;
    const token = this.extractToken(client);
    if (token) {
      try {
        const payload = this.jwt.verify<{ sub: string; email: string; role: string; typ: string }>(token, {
          secret: this.config.get<string>('JWT_ACCESS_SECRET'),
        });
        if (payload.typ === 'access') {
          const user: SocketUser = { id: payload.sub, email: payload.email, role: payload.role };
          client.data.user = user;
          void client.join(`user:${user.id}`);
        }
      } catch {
        // Guests may still subscribe to public schedule rooms.
      }
    }
  }

  handleDisconnect(_client: Socket): void {
    // Rooms are cleaned up automatically by Socket.IO.
  }

  private extractToken(client: Socket): string | null {
    const authToken = client.handshake.auth?.token as string | undefined;
    if (authToken) return authToken;
    const header = client.handshake.headers.authorization;
    if (header?.startsWith('Bearer ')) return header.slice(7);
    const cookieHeader = client.handshake.headers.cookie;
    if (!cookieHeader) return null;
    for (const part of cookieHeader.split(';')) {
      const [name, ...rest] = part.trim().split('=');
      if (name === 'bt_access') return decodeURIComponent(rest.join('='));
    }
    return null;
  }

  @SubscribeMessage('schedule:join')
  async joinSchedule(client: Socket, payload: { scheduleId?: string }): Promise<{ joined: string | null }> {
    const scheduleId = typeof payload?.scheduleId === 'string' ? payload.scheduleId : null;
    if (!scheduleId) return { joined: null };
    await client.join(`schedule:${scheduleId}`);
    return { joined: scheduleId };
  }

  @SubscribeMessage('schedule:leave')
  async leaveSchedule(client: Socket, payload: { scheduleId?: string }): Promise<{ left: string | null }> {
    const scheduleId = typeof payload?.scheduleId === 'string' ? payload.scheduleId : null;
    if (!scheduleId) return { left: null };
    await client.leave(`schedule:${scheduleId}`);
    return { left: scheduleId };
  }

  emitSeatUpdate(scheduleId: string, event: Record<string, unknown>): void {
    if (!this.server) return;
    this.server.to(`schedule:${scheduleId}`).emit('seat:update', { scheduleId, ...event });
  }

  emitNotification(userId: string, notification: Record<string, unknown>): void {
    if (!this.server) return;
    this.server.to(`user:${userId}`).emit('notification', notification);
  }

  emitBookingUpdate(userId: string, payload: Record<string, unknown>): void {
    if (!this.server) return;
    this.server.to(`user:${userId}`).emit('booking:update', payload);
  }
}
