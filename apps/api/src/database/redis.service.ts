import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

interface MemoryEntry {
  value: string;
  expiresAt: number | null;
}

/**
 * Redis wrapper used for seat-hold caching, rate coordination and pub/sub.
 * If Redis is unreachable the service degrades gracefully to an in-process
 * store; PostgreSQL remains the source of truth for all seat state.
 */
@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: Redis | null = null;
  private readonly memory = new Map<string, MemoryEntry>();
  private readonly url: string | undefined;

  constructor(config: ConfigService) {
    this.url = config.get<string>('REDIS_URL') || undefined;
  }

  async onModuleInit(): Promise<void> {
    await this.connect();
  }

  async connect(): Promise<void> {
    if (!this.url || this.client) return;
    try {
      const client = new Redis(this.url, {
        lazyConnect: true,
        connectTimeout: 2000,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        retryStrategy: (times) => (times > 3 ? null : Math.min(times * 200, 1000)),
      });
      client.on('error', () => undefined);
      await client.connect();
      await client.ping();
      this.client = client;
      this.logger.log('Redis connected');
    } catch {
      this.client = null;
      this.logger.warn('Redis unavailable – using in-process fallback for seat locks/cache');
    }
  }

  get isAvailable(): boolean {
    return this.client !== null && this.client.status === 'ready';
  }

  private memGet(key: string): string | null {
    const entry = this.memory.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== null && entry.expiresAt <= Date.now()) {
      this.memory.delete(key);
      return null;
    }
    return entry.value;
  }

  async get(key: string): Promise<string | null> {
    if (this.isAvailable) {
      try {
        return await this.client!.get(key);
      } catch {
        /* fall through to memory */
      }
    }
    return this.memGet(key);
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    if (this.isAvailable) {
      try {
        if (ttlSeconds && ttlSeconds > 0) await this.client!.set(key, value, 'EX', ttlSeconds);
        else await this.client!.set(key, value);
        return;
      } catch {
        /* fall through */
      }
    }
    this.memory.set(key, {
      value,
      expiresAt: ttlSeconds && ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : null,
    });
  }

  async del(...keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    if (this.isAvailable) {
      try {
        await this.client!.del(...keys);
      } catch {
        /* ignore */
      }
    }
    for (const key of keys) this.memory.delete(key);
  }

  async ttl(key: string): Promise<number> {
    if (this.isAvailable) {
      try {
        return await this.client!.ttl(key);
      } catch {
        /* fall through */
      }
    }
    const entry = this.memory.get(key);
    if (!entry) return -2;
    if (entry.expiresAt === null) return -1;
    return Math.max(0, Math.ceil((entry.expiresAt - Date.now()) / 1000));
  }

  async incrWithTtl(key: string, ttlSeconds: number): Promise<number> {
    if (this.isAvailable) {
      try {
        const value = await this.client!.incr(key);
        if (value === 1) await this.client!.expire(key, ttlSeconds);
        return value;
      } catch {
        /* fall through */
      }
    }
    const current = Number(this.memGet(key) ?? '0') + 1;
    const existing = this.memory.get(key);
    this.memory.set(key, {
      value: String(current),
      expiresAt: existing?.expiresAt ?? Date.now() + ttlSeconds * 1000,
    });
    return current;
  }

  /** Creates a dedicated connection suitable for BullMQ workers. */
  createBullConnection(): Redis | null {
    if (!this.url) return null;
    try {
      const conn = new Redis(this.url, {
        maxRetriesPerRequest: null,
        enableReadyCheck: false,
        lazyConnect: false,
      });
      conn.on('error', () => undefined);
      return conn;
    } catch {
      return null;
    }
  }

  getClient(): Redis | null {
    return this.isAvailable ? this.client : null;
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client) {
      try {
        await this.client.quit();
      } catch {
        this.client.disconnect();
      }
      this.client = null;
    }
  }
}
