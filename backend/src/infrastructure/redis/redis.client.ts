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

/** Fills the bucket for the time gone by, then takes one token. All in one step, so servers can share it. */
const TAKE_TOKEN = `
local t = redis.call('TIME')
local now = tonumber(t[1]) + tonumber(t[2]) / 1000000
local capacity, rate = tonumber(ARGV[1]), tonumber(ARGV[2])
local saved = redis.call('HMGET', KEYS[1], 'tokens', 'at')
local tokens = math.min(capacity, (tonumber(saved[1]) or capacity) + math.max(0, now - (tonumber(saved[2]) or now)) * rate)
local wait = 0
if tokens >= 1 then tokens = tokens - 1 else wait = math.ceil((1 - tokens) / rate) end
redis.call('HSET', KEYS[1], 'tokens', tostring(tokens), 'at', tostring(now))
redis.call('EXPIRE', KEYS[1], math.ceil(capacity / rate) + 1)
return wait`;

/** Seconds to wait (0 = go on), or null if Redis is down/disabled. */
export async function redisTakeToken(key: string, capacity: number, perSecond: number): Promise<number | null> {
  const client = await readyClient();
  if (!client) return null;
  try {
    return Number(await client.eval(TAKE_TOKEN, 1, key, capacity, perSecond));
  } catch (err) {
    logRedis(`token bucket ${key} failed`, err);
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
