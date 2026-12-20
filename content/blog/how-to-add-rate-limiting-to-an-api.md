---
title: "How to add rate limiting to an API"
description: "What to key on, why fixed windows let a burst through, the token bucket in Redis that actually holds under concurrency, and what to return when someone is over the limit."
date: "2026-12-20"
id: 51
tags: ["Node.js", "Postgres", "Product engineering"]
---

Every API eventually needs a limit, and the first version is usually a counter in memory that works perfectly until there are two instances. Then someone moves it to Redis, and the second version has a race that lets a burst through once a day, which is exactly often enough to never get fixed.

Here is the version that holds up, and the decisions behind it.

## Decide what you are limiting

The key matters more than the algorithm. Three common choices:

**User or account id.** The right key for anything behind a login. It survives a change of IP and it charges the person who actually caused the load.

**API key or token.** For machine clients. Same idea, and it lets you give different limits to different customers without special cases in the code.

**IP address.** Only correct for unauthenticated endpoints, and only approximately. A campus, an office or a mobile carrier NAT puts thousands of people behind one address, so a per-IP limit on login is a denial of service against a building. Use it for the endpoints that have no identity, and set the limit high enough that a shared address is not punished.

Most systems need two limits at once: one per identity, and one per IP, with the IP limit looser. The per-IP one catches the script that creates a thousand accounts; the per-identity one catches the one account that hammers you.

## Pick an algorithm by what you are protecting

**Fixed window** counts requests per minute and resets on the minute. Simple, and it has a known hole: a client can send the full allowance at 12:59:59 and the full allowance again at 13:00:00, so the real rate over any two seconds is double the limit. For a cheap read endpoint, nobody cares. For a login endpoint or an expensive job, that hole is the whole thing.

**Sliding window** fixes the boundary by counting over the last N seconds rather than the calendar minute. The exact version keeps a timestamp per request, which costs memory per key. The approximation keeps the current window and the previous one and interpolates between them, which is cheap and close enough for almost everything.

**Token bucket** models a rate plus a burst. A bucket holds up to `capacity` tokens, refills at `rate` per second, and each request takes one. A client that has been quiet can spend its saved tokens in a burst, up to the capacity, and then settles to the sustained rate. This is what you want for an API with human users: people do not click evenly, and punishing them for that is bad product.

For an API, token bucket is usually the right answer. For protecting a shared resource from a flood, sliding window is easier to reason about.

## The Redis version that holds

The naive Redis limiter is `INCR` then `EXPIRE`. If the process dies between the two, the key never expires and the user is blocked forever. It also reads and writes in two round trips, so two concurrent requests can both see `4` and both proceed at a limit of 5.

Do it in one atomic script:

```lua
-- token bucket: KEYS[1] = key, ARGV = capacity, refillPerSec, now, cost
local capacity = tonumber(ARGV[1])
local rate = tonumber(ARGV[2])
local now = tonumber(ARGV[3])
local cost = tonumber(ARGV[4])

local data = redis.call("HMGET", KEYS[1], "tokens", "ts")
local tokens = tonumber(data[1]) or capacity
local ts = tonumber(data[2]) or now

local elapsed = math.max(0, now - ts) / 1000
tokens = math.min(capacity, tokens + elapsed * rate)

local allowed = tokens >= cost
if allowed then tokens = tokens - cost end

redis.call("HMSET", KEYS[1], "tokens", tokens, "ts", now)
redis.call("PEXPIRE", KEYS[1], math.ceil(capacity / rate * 1000) + 1000)

return { allowed and 1 or 0, math.floor(tokens), math.ceil((cost - tokens) / rate * 1000) }
```

```ts
const [allowed, remaining, retryAfterMs] = await redis.eval(
  bucketLua, 1, `rl:${key}`, capacity, refillPerSec, Date.now(), cost,
);
```

The script runs atomically, so concurrent requests cannot both spend the last token. The TTL is computed from the bucket's own geometry: once a bucket has been idle long enough to refill completely, the key is equivalent to a fresh one, so it can expire.

Use the server's clock (`Date.now()` passed in, or `TIME` inside the script) and not the client's. Two instances with skewed clocks otherwise disagree about the refill rate.

## What to return

`429 Too Many Requests`, plus a `Retry-After` in seconds, and the standard-ish headers so a client can behave:

```
HTTP/1.1 429 Too Many Requests
Retry-After: 12
RateLimit-Limit: 60
RateLimit-Remaining: 0
RateLimit-Reset: 12
```

The body should say which limit was hit and when it resets, in plain words. A client that cannot tell whether it hit the per-user or the per-IP limit will retry into the same wall.

For machine clients, be generous with the headers and honest with the status code. For browsers, remember that a 429 on a page load looks like a broken site, so put a friendly page in front of it.

## The failure mode nobody plans

What happens when Redis is down? Two answers, and you have to pick one on purpose.

**Fail open** means requests are allowed when the limiter is unavailable. The API stays up, and during an outage you have no protection. Right for a product where availability matters more than a flood.

**Fail closed** means requests are rejected. Protection holds, and a Redis blip becomes a full outage. Right for an expensive endpoint where an unthrottled flood would take down the database anyway.

Write the choice in a comment next to the code, because the next person will assume the other one.

## Test the boundary, not the happy path

Three tests cover most of it: exactly at the limit, one over the limit, and the refill. Then a concurrency test: fire 50 requests at a limit of 10 from the same key and assert that exactly 10 succeeded. That is the test that fails on the naive implementation and passes on the Lua one.

## What I would tell someone starting today

1. **Key on identity first, IP second.** A per-IP limit on a shared network punishes everyone in the building.
2. **Use a token bucket for humans.** People burst, and a fixed window punishes them for it.
3. **Make the check atomic.** Lua in Redis, one round trip, server clock.
4. **Return `Retry-After` and say which limit was hit.** A limit nobody can reason about gets bypassed with a second account.
5. **Decide fail-open or fail-closed before the outage decides for you.**

Rate limiting looks like a middleware detail until the first script finds your expensive endpoint. Ten lines of Lua and a decision about failure are the difference between a limit and a suggestion.
