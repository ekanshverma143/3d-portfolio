---
title: "Why your Redis lock doesn't actually lock"
description: "SET NX PX is only half of it. Locks that expire mid-work, releases that delete someone else's lock, and why a lock for correctness needs a fencing token or a unique constraint."
date: "2026-12-15"
id: 46
tags: ["Node.js", "Postgres", "Product engineering"]
---

Two workers processed the same job at the same time. The lock was there. It was even set with `NX` and an expiry, the pattern everyone copies. It still did not stop anything, and the reason is worth understanding before you reach for a lock again.

Redis locks fail in four different ways, and only one of them is about Redis.

## The lock that never expires

The classic version is two commands:

```ts
const ok = await redis.setnx("lock:job:42", "1");
if (ok) await redis.expire("lock:job:42", 30);
```

If the process dies between those two lines, the lock exists with no expiry and the job is blocked forever. The fix is one command, because `SET` takes options:

```ts
const ok = await redis.set("lock:job:42", token, "PX", 30000, "NX");
```

`NX` means only set if absent, `PX 30000` sets the expiry in the same atomic operation. There is no window. This is the part most people get right, and it is the easiest part.

## The lock that expires while you are still working

Here is the one that produces duplicate work in production.

Your lock has a 30-second TTL. Your job usually takes 4 seconds. One day the database is slow, or the process hits a long garbage collection pause, or the network stalls, and the job takes 35. The lock expires at 30, worker B takes it, and now two workers are inside the critical section. Worker A is not aware that it lost the lock. It finishes its work and writes its result, and so does B.

A longer TTL only moves the number. It does not remove the case, because the pause you did not predict is the whole problem. A renewal thread helps, and has the same flaw: if the process pauses, the renewal does not run either.

This is the part that cannot be fixed with a better Redis command. It is a property of any lock held by a process that can be paused: between "I still hold the lock" and "I write", time passes, and the lock can be gone.

## The release that deletes someone else's lock

The second production bug follows from the first. Worker A finishes late, deletes the key, and deletes worker B's lock along with it. Now a third worker can walk in while B is still working.

The fix is to release only your own lock, by comparing the value before deleting:

```lua
-- release.lua
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
else
  return 0
end
```

```ts
const token = crypto.randomUUID();
await redis.set(`lock:job:${id}`, token, "PX", 30000, "NX");
// ...
await redis.eval(releaseLua, 1, `lock:job:${id}`, token);
```

The check and the delete have to be one operation, which is why this is Lua and not two round trips. Two round trips is the same bug with extra steps.

Note what this buys: it prevents A from deleting B's lock. It does not prevent A from doing its work after losing the lock. Those are separate problems, and the second one is the one that corrupts data.

## The failover that loses the lock

A single Redis instance with a replica has an async replication window. The primary accepts `SET NX`, dies before the write reaches the replica, the replica is promoted, and the lock does not exist. Two workers, one lock, no pause required.

Sentinel and cluster do not fix this; they reduce how often it happens. Redlock, the multi-instance algorithm, is the usual answer, and it has a well-known critique: it still cannot give you correctness when a client can pause, and the clock assumptions are hard to verify. My read is the same as the one that critique makes: use it for efficiency, not for correctness, and treat the difference as important.

## Efficiency locks and correctness locks

This distinction decides whether any of the above matters.

A **correctness lock** is protecting an invariant: one invoice per order, one writer per row, no double charge. For that, a lock alone is never enough, because of the pause. You need something at the resource that rejects the second writer, and that something is a fencing token or a unique constraint.

A **fencing token** is a number that increases every time the lock is granted. The worker sends it with each write, and the resource rejects a write whose token is lower than the highest it has seen. Worker A's late write arrives with token 7, the resource has already seen 8 from worker B, and the write is refused. The lock is now advisory; the resource is the authority.

Redis does not hand you fencing tokens by default. `INCR` gives you a monotonic number, and if you pass it through to the database and check it there, you have a real fence. If you do not, you have a lock and a hope.

A **unique constraint** is the cheaper fence for the common case. If the job's effect is one row, then `INSERT ... ON CONFLICT DO NOTHING` on a natural key makes the second worker a no-op, lock or no lock. I wrote about that pattern for webhooks in [Why your webhook fires twice](/blog/why-your-webhook-fires-twice), and the same shape covers most "only one worker may do this" cases.

An **efficiency lock** is protecting work, not truth: don't run the expensive cache rebuild twice, don't let five workers scrape the same feed. Here a rare duplicate is fine, and a simple `SET NX PX` with a sensible TTL is exactly the right tool. Cheap, fast, and no ceremony.

Most lock bugs I have seen come from using an efficiency lock where a correctness lock was needed. The code looks identical and the failure only shows up under load.

## What I would tell someone starting today

1. **One command, not two.** `SET key token PX 30000 NX`. Never `SETNX` then `EXPIRE`.
2. **Release by token, in Lua.** Otherwise a late worker deletes the current holder's lock.
3. **Assume the lock can expire mid-work.** Pauses and slow queries are not hypothetical, and renewal has the same hole.
4. **Decide which kind of lock you need.** If the answer is correctness, put a unique constraint or a fencing token at the resource and treat the lock as an optimisation.
5. **Keep the critical section short.** A lock held across an HTTP call is a lock that will expire, and a design that does not need the lock at all.

Redis is a good place to put a lock. It is a bad place to put the only thing standing between you and two writers.
