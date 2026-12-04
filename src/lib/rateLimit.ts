import { NextRequest } from 'next/server'

type Bucket = {
  count: number
  resetAt: number
}

const buckets = new Map<string, Bucket>()
let lastPrune = Date.now()

function pruneExpired(now: number) {
  if (now - lastPrune < 60_000) return
  lastPrune = now
  buckets.forEach((bucket, key) => {
    if (bucket.resetAt <= now) buckets.delete(key)
  })
}

export function getClientIp(request: NextRequest) {
  const forwarded = request.headers.get('x-forwarded-for')
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim()
    if (first) return first.slice(0, 64)
  }
  const realIp = request.headers.get('x-real-ip')?.trim()
  if (realIp) return realIp.slice(0, 64)
  return 'local'
}

export function checkRateLimit(key: string, maxRequests: number, windowMs: number) {
  const now = Date.now()
  pruneExpired(now)
  const existing = buckets.get(key)
  if (!existing || existing.resetAt <= now) {
    return { allowed: true, remaining: maxRequests, retryAfterSeconds: 0 }
  }
  if (existing.count >= maxRequests) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    }
  }
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - existing.count),
    retryAfterSeconds: 0,
  }
}

export function recordRateLimitHit(key: string, windowMs: number) {
  const now = Date.now()
  pruneExpired(now)
  const existing = buckets.get(key)
  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs })
    return
  }
  existing.count += 1
}

export function resetRateLimit(key: string) {
  buckets.delete(key)
}
