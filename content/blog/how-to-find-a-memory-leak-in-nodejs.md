---
title: "How to find a memory leak in Node.js"
description: "Your process climbs until it restarts. How to confirm it is a real leak, read two heap snapshots against each other, and the six causes that account for most of them."
date: "2026-12-19"
id: 50
tags: ["Node.js", "Observability", "Product engineering"]
---

The process starts at 120MB, sits at 900MB by evening, and a restart makes it healthy again. Everyone calls it a memory leak, and half the time it is not: it is a cache warming up, a connection pool filling, or a JIT that has not settled. The other half of the time it is a real leak, and the only way to tell is to look at what is actually retained.

## First, confirm it is a leak

A leak has a shape: it grows, it does not come back down, and it keeps growing under steady load. A cache that fills and stays flat is not a leak. A pool that grows with concurrency and shrinks after is not a leak.

So measure `heapUsed` after a forced collection, over time, at constant load:

```js
// run with node --expose-gc
setInterval(() => {
  global.gc();
  const m = process.memoryUsage();
  console.log({
    heapUsedMB: Math.round(m.heapUsed / 1e6),
    heapTotalMB: Math.round(m.heapTotal / 1e6),
    externalMB: Math.round(m.external / 1e6),
    arrayBuffersMB: Math.round(m.arrayBuffers / 1e6),
    rssMB: Math.round(m.rss / 1e6),
  });
}, 60_000);
```

Forcing GC before reading is the important part. Without it, `heapUsed` includes garbage that has not been collected yet, and the line looks like a staircase that is actually just allocation rate.

If `heapUsed` after GC climbs steadily over an hour at steady load, you have a leak. If `rss` climbs but `heapUsed` is flat, the growth is outside the JS heap, and a heap snapshot will not show it. Look at `external` and `arrayBuffers` instead: that is usually Buffers, a stream that is not being consumed, or a native addon.

## Then find what is retained

Two snapshots, ten minutes apart, compared.

```bash
node --inspect=0.0.0.0:9229 server.js
```

Open Chrome, go to `chrome://inspect`, connect, then in the Memory panel take a heap snapshot, wait for the growth, force GC, take another, and use "Comparison" against the first. Sort by "Delta" and look for objects whose count grew in proportion to the traffic. The constructor names are usually enough: `Socket`, `Timeout`, `Array`, `Buffer`, or a class of yours.

The retained size matters more than the shallow size. A small object holding a reference to a 10MB array is a 10MB leak, and the shallow size says 40 bytes.

For a leak that only appears in production, take the snapshots there. `--heapsnapshot-signal=SIGUSR2` writes one to disk on demand without a restart, which is the least invasive way to catch a slow leak on a live process.

## The six causes

**Listeners that accumulate.** Something adds a listener on every request, or every reconnect, and never removes it. The classic is an `EventEmitter` with a warning at eleven listeners that someone silenced with `setMaxListeners(0)`. Check `emitter.listenerCount(event)` over time.

**Unbounded caches.** A `Map` used as a cache with no eviction is a leak with a purpose. Every key you have ever seen stays forever. Bound it, or use an LRU with a size limit. The same applies to a `Set` of processed IDs, which is also a correctness pattern I have written about, and which needs pruning for exactly this reason.

**Closures held by timers.** A `setInterval` that captures a request object keeps that request alive until the interval is cleared. If the interval is created per request and never cleared, every request is retained forever. This one is nasty because the interval itself looks harmless.

**Promises that never settle.** A `fetch` with no timeout, a queue wait with no deadline, a stream that ends without resolving. The closure holds the response body, the headers and everything the handler touched.

**Streams and sockets not destroyed.** A connection that errors and is not destroyed keeps its buffers. A readable stream nobody consumes fills its internal buffer until it is paused, then holds it. On a proxy or an HTTP client, this shows up as `external` memory growing, not heap.

**Module-level state.** Anything stored on a module scope lives as long as the process. In a serverless runtime this is worse: the module stays warm between invocations, so a per-invocation push into a module array accumulates across requests that look isolated.

## Fix the ownership, not the symptom

Clearing a cache on a timer is a bandage. The fix is to decide who owns each object and when it dies.

Caches get a maximum size and an eviction policy. Per-request objects are created inside the handler and referenced only from it. Timers are cleared in a `finally`, or replaced with `AbortSignal.timeout()`. Sockets are destroyed on error and on close. Event listeners added per connection are removed on the same event that created them.

`WeakMap` helps when the key's lifetime should decide the value's: an entry disappears when the key is collected. It does not help when the key is a string or a number, which is most caches, so it is not a general answer.

## Verify with a soak test

A fix is not proven by the process staying up for an hour at low traffic. Run steady load for an hour or two, log `heapUsed` after GC every minute, and look at the slope. Flat within noise is the pass. A slope of 2MB per minute at 100 requests per second is a leak that will page someone at 3am regardless of how good the fix felt.

Add that to CI as a nightly job if the service is long-lived. It catches the regression at the commit that introduced it, which is the only time it is cheap to find.

## What I would tell someone starting today

1. **Force GC before you believe a number.** Otherwise you are measuring allocation rate, not retention.
2. **Compare two snapshots, sorted by delta.** The constructor names usually name the bug.
3. **Check `external` when the heap is flat.** Buffers and streams do not appear in a heap snapshot.
4. **Suspect listeners, caches, timers and streams first.** They account for most of what I have had to chase.
5. **Prove the fix with a soak test.** Flat after GC under steady load, or it is not fixed.

Memory leaks are slow and boring until the process dies at the worst moment. The measurement is cheap, and it turns a rumour into a constructor name.
