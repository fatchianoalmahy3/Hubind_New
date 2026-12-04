import type { Request } from 'express';
import {
  incrementSharedRateLimit,
  resetSharedRateLimit,
} from '../services/redisSharedLayer';

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, RateLimitBucket>();

export function extractClientIp(req: Request): string {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || req.ip || req.socket?.remoteAddress || 'unknown';
}

export function checkSlidingRateLimit(
  namespace: string,
  identifier: string,
  maxAttempts: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const key = `${namespace}::${identifier}`;
  const existing = buckets.get(key);

  if (!existing || now >= existing.resetAt) {
    if (buckets.size >= 5000) {
      for (const [k, b] of buckets.entries()) {
        if (now >= b.resetAt) buckets.delete(k);
      }
      if (buckets.size >= 5000) {
        const first = buckets.keys().next().value;
        if (first) buckets.delete(first);
      }
    }
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }

  existing.count += 1;
  if (existing.count > maxAttempts) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export async function checkDistributedRateLimit(
  namespace: string,
  identifier: string,
  maxAttempts: number,
  windowMs: number
): Promise<{ allowed: boolean; retryAfterSec: number }> {
  const shared = await incrementSharedRateLimit(namespace, identifier, maxAttempts, windowMs);
  if (shared) {
    return shared;
  }
  return checkSlidingRateLimit(namespace, identifier, maxAttempts, windowMs);
}

export function resetSlidingRateLimit(namespace: string, identifier: string): void {
  buckets.delete(`${namespace}::${identifier}`);
}

export async function resetDistributedRateLimit(
  namespace: string,
  identifier: string
): Promise<void> {
  buckets.delete(`${namespace}::${identifier}`);
  await resetSharedRateLimit(namespace, identifier);
}
