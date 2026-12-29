import Redis from "ioredis";
import { config } from "../../config";

const globalForRedis = globalThis as unknown as {
  redis?: Redis | null;
  redisDisabled?: boolean;
};

function logRedis(message: string, err?: unknown) {
  const detail = err instanceof Error ? err.message : err ? String(err) : "";
  console.warn("[redis]", message, detail);
}

function createClient(): Redis | null {
  if (!config.redisUrl) return null;

  const client = new Redis(config.redisUrl, {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    enableReadyCheck: true,
    enableOfflineQueue: false,
    connectTimeout: 1500,
    retryStrategy(times) {
      return Math.min(times * 200, 2000);
    },
  });

  client.on("error", (err) => {
    logRedis("connection error", err);
  });

  return client;
}

function getClient(): Redis | null {
  if (globalForRedis.redisDisabled) return null;
  if (globalForRedis.redis !== undefined) return globalForRedis.redis;
  const client = createClient();
  globalForRedis.redis = client;
  if (!client) globalForRedis.redisDisabled = true;
  return client;
}

async function readyClient(): Promise<Redis | null> {
  const client = getClient();
  if (!client) return null;
  try {
    if (client.status === "wait") {
      await client.connect();
    }
    if (client.status === "ready" || client.status === "connect") {
      return client;
    }
    return null;
  } catch (err) {
    logRedis("connect failed", err);
    return null;
  }
}

export function isRedisEnabled(): boolean {
  return Boolean(config.redisUrl);
}

export async function connectRedis(): Promise<"up" | "disabled" | "down"> {
  if (!config.redisUrl) return "disabled";
  const client = await readyClient();
  if (client && (client.status === "ready" || client.status === "connect")) return "up";
  return "down";
}

export async function redisHealth(): Promise<"up" | "disabled" | "down"> {
  if (!config.redisUrl) return "disabled";
  const client = await readyClient();
  if (!client) return "down";
  try {
    const pong = await client.ping();
    return pong === "PONG" ? "up" : "down";
  } catch (err) {
    logRedis("PING failed", err);
    return "down";
  }
}

export async function redisGet(key: string): Promise<string | null> {
  const client = await readyClient();
  if (!client) return null;
  try {
    return await client.get(key);
  } catch (err) {
    logRedis(`GET ${key} failed`, err);
    return null;
  }
}

export async function redisSet(key: string, value: string, ttlSeconds: number): Promise<boolean> {
  const client = await readyClient();
  if (!client) return false;
  try {
    const ttl = Math.max(1, Math.floor(ttlSeconds));
    await client.set(key, value, "EX", ttl);
    return true;
  } catch (err) {
    logRedis(`SET ${key} failed`, err);
    return false;
  }
}

export async function redisSetNx(key: string, value: string, ttlSeconds: number): Promise<boolean> {
  const client = await readyClient();
  if (!client) return false;
  try {
    const ttl = Math.max(1, Math.floor(ttlSeconds));
    const result = await client.set(key, value, "EX", ttl, "NX");
    return result === "OK";
  } catch (err) {
    logRedis(`SET NX ${key} failed`, err);
    return false;
  }
}

export async function redisDel(...keys: string[]): Promise<boolean> {
  const client = await readyClient();
  if (!client || keys.length === 0) return false;
  try {
    await client.del(...keys);
    return true;
  } catch (err) {
    logRedis(`DEL ${keys.join(",")} failed`, err);
    return false;
  }
}

export async function redisDelByPattern(pattern: string): Promise<boolean> {
  const client = await readyClient();
  if (!client) return false;
  try {
    const keys: string[] = [];
    let cursor = "0";
    do {
      const [next, batch] = await client.scan(cursor, "MATCH", pattern, "COUNT", 100);
      cursor = next;
      keys.push(...batch);
    } while (cursor !== "0");
    if (keys.length > 0) {
      await client.del(...keys);
    }
    return true;
  } catch (err) {
    logRedis(`SCAN/DEL ${pattern} failed`, err);
    return false;
  }
}

/** INCR with expire on first hit. Returns null if Redis is down/disabled. */
export async function redisIncr(key: string, ttlSeconds: number): Promise<number | null> {
  const client = await readyClient();
  if (!client) return null;
  try {
    const count = await client.incr(key);
    if (count === 1) {
      await client.expire(key, Math.max(1, Math.floor(ttlSeconds)));
    }
    return count;
  } catch (err) {
    logRedis(`INCR ${key} failed`, err);
    return null;
  }
}

export async function disconnectRedis(): Promise<void> {
  const client = globalForRedis.redis;
  if (!client) return;
  try {
    await client.quit();
  } catch (err) {
    logRedis("quit failed", err);
    try {
      client.disconnect();
    } catch {
      // ignore
    }
  }
  globalForRedis.redis = undefined;
}
