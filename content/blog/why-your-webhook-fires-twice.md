---
title: "Why your webhook fires twice"
description: "Stripe, Razorpay and most senders retry, so one payment can produce two invoices. How an idempotency key, a unique constraint and a two-phase handler make retries harmless."
date: "2026-12-11"
id: 42
tags: ["Node.js", "Postgres", "Product engineering"]
---

The first sign is usually a duplicate invoice, or a customer with two subscriptions, or an email that went out twice. You look at the logs and find the same event ID twice, a few seconds apart, with your handler returning 200 both times.

Nothing is broken. The sender did what it promises to do, which is deliver at least once. Every serious webhook system retries: on a timeout, on a 5xx, on a connection reset, and sometimes on nothing at all. If your endpoint takes four seconds and the sender's timeout is three, it retries while your first copy is still working. Your handler can finish the job and still return a 500 because the response never got back in time.

So the question is not how to stop retries. It is how to make a retry cost nothing.

## The two fixes that do not work

**Dedupe in memory.** A `Set` of event IDs in the process is the first thing people write, and it fails in every way that matters: it is empty after a deploy, it is per-instance so two workers each process the same event, and it grows until someone restarts the service.

**Check, then insert.** The other common version is a `SELECT` to see whether the event was handled, then an `INSERT` if not. Two retries arriving at the same moment both see nothing, both insert, and now you have two rows and two side effects. The window is small and it will be hit, because retries arrive in bursts.

Both fail for the same reason: the check and the write are not one operation. The database can do that for you.

## Let a unique constraint decide

Every webhook has something that identifies it. Use the sender's own event ID when it exists. When it does not, hash the body plus the endpoint, because the same body delivered to a different handler is a different event.

Then make that ID a column with a unique constraint, and insert it as the first thing the handler does:

```sql
CREATE TABLE webhook_events (
  id          bigserial PRIMARY KEY,
  provider    text NOT NULL,
  event_id    text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, event_id)
);
```

```ts
await db.transaction(async (tx) => {
  const inserted = await tx.query(
    `INSERT INTO webhook_events (provider, event_id)
     VALUES ($1, $2) ON CONFLICT DO NOTHING
     RETURNING id`,
    [provider, eventId],
  );
  if (inserted.rowCount === 0) return; // already handled, ack quietly
  await applyEvent(tx, event);
});
```

Three details make this work.

The insert and the work are in **one transaction**. If the handler throws, the key rolls back with it and the retry gets a clean attempt. If the key were committed first and the work failed, the retry would find the key and skip, and the event would be lost forever.

The conflict is a **no-op**, not an error. A retry is normal traffic, not an exception. It should return 200 and move on.

The insert happens **before** anything with a side effect. That is the whole point of the ordering.

## When the side effect is outside the database

Email, payments and third-party APIs cannot join your transaction. This is where the single-transaction version quietly breaks: the key commits, then the provider call times out, and the retry is told "already handled" while nothing was sent.

The fix is a status column and a second idempotency key, this time on the outbound call.

```ts
// inside the transaction
const row = await tx.query(
  `INSERT INTO webhook_events (provider, event_id, status)
   VALUES ($1, $2, 'processing') ON CONFLICT DO NOTHING RETURNING id`,
  [provider, eventId],
);
if (row.rowCount === 0) return;
```

Then, after the transaction commits, make the external call with an idempotency key derived from the event ID (`${provider}:${eventId}:invoice`). Most payment APIs accept one and will return the original result on a repeat. When the call returns, mark the row `done`. If the process dies in between, a sweeper picks up rows stuck in `processing` older than a few minutes and retries them, which is safe precisely because the outbound key is the same.

The rule I keep coming back to: never record success before the thing succeeded, and never do the thing before recording that you are about to.

## Order is not guaranteed either

Duplicates are the visible problem. Reordering is the one that bites later. A subscription event can arrive before the payment that created it, and a refund can arrive before the charge. If your handler applies events in arrival order, it will happily move an entity backwards.

Two things help. Store the sender's own event timestamp or sequence and ignore an update that is older than what you already applied. And for anything that matters, do not trust the event body as the current state: fetch the object from the provider's API by ID and store what it says now. The event tells you something changed; the API tells you what it changed to.

## Verify, then ack, then work

Verify the signature before you touch the database. An endpoint that accepts unsigned bodies is a public write API, and someone will find it.

After that, ack fast. Queue the payload and return 200 within a second or two if you can. But the dedupe insert has to happen at ack time, before the queue, or the retry will not know the first copy is already sitting in the queue.

Two more things worth doing on day one. Log the event ID on every line of the handler, so a duplicate is obvious in a search instead of a mystery. And cap your retry window: keep events long enough to cover the sender's retry schedule, then prune. A table that grows forever is its own outage.

## Test it by sending it twice

The test that catches almost everything is short: post the same event twice, assert one row and one side effect. Then post it twice with the handler throwing on the first attempt, and assert the retry still does the work. Then post two events out of order and assert the entity ends in the right state.

If those three pass, your handler is probably fine. If you only have time for one, send it twice.

## What I would tell someone starting today

1. **Assume at least once.** Design the handler so a second delivery is boring, not so that a second delivery is impossible.
2. **Let a unique constraint arbitrate.** The database is the only thing that sees both requests at once.
3. **Key the external call too.** A transaction cannot cover an email or a charge, so give the provider its own idempotency key.
4. **Store the sender's timestamp and fetch current state.** Arrival order is not event order.
5. **Log the event ID everywhere.** When it happens in production, you want a search, not an investigation.

Retries are not a bug in the sender. They are the contract. The handler that treats a duplicate as ordinary traffic is the one that stops waking people up at night.
