---
title: "How to run a Postgres migration without locking your table"
description: "One ALTER TABLE can stall every query behind it, even when the change itself takes milliseconds. lock_timeout, NOT VALID constraints, concurrent indexes and batched backfills."
date: "2026-12-13"
id: 44
tags: ["Postgres", "Node.js", "Product engineering"]
---

The migration was one line: add a column, default it, done. It took four milliseconds. It also took the site down for about forty seconds, because a column add takes an `ACCESS EXCLUSIVE` lock, and the table had a report query running on it that had been going for half a minute.

That second part is the bit people miss. The `ALTER TABLE` waits politely for the long query to finish. While it waits, it holds a place in the lock queue. Postgres queues locks in order, so every `SELECT` and `INSERT` that arrives after it queues behind it, waiting on a lock that is itself waiting on a read. A migration that would have been instant becomes a full outage, and nothing in the migration looks wrong.

## Set a lock timeout before anything else

The first line of every migration should be a limit on how long it is allowed to wait for a lock:

```sql
SET lock_timeout = '2s';
SET statement_timeout = '30s';
```

Now a blocked migration fails fast instead of stacking traffic behind it. A failure you retry is a much better outcome than a queue you cannot see.

In practice you wrap the migration in a small retry loop, because the first few attempts will hit the timeout while long queries drain:

```ts
for (let attempt = 1; attempt <= 10; attempt++) {
  try {
    await db.query("SET lock_timeout = '2s'");
    await db.query(sql);
    return;
  } catch (err) {
    if (err.code !== "55P03") throw err; // 55P03 = lock_not_available
    await sleep(2000 * attempt);
  }
}
throw new Error("migration could not get its lock");
```

`55P03` is the code for "lock not available", which here means "try again in a minute", not "the migration is broken".

## The operations that rewrite the table

Some changes are catalog-only and some rewrite every row. Rewriting a table with a hundred million rows means minutes of I/O and a lock held for the duration, which no timeout will save you from.

Rewrites: changing a column type that is not binary-compatible (`int` to `bigint`, `text` to `uuid`), adding a column with a volatile default such as `random()` or `gen_random_uuid()`, and setting a `NOT NULL` on a column that needs a full scan to prove it.

No rewrite: adding a nullable column, adding a column with a constant default (Postgres 11 and later store it in the catalog), dropping a column, and widening a `varchar` length.

When you are not sure, run it against a copy of production and watch the time. A migration that takes seconds on a copy will take minutes on the real table under load.

## Add constraints without the scan

`ALTER TABLE ... ADD CONSTRAINT` validates every existing row while holding a strong lock. The way around it is two steps:

```sql
ALTER TABLE orders
  ADD CONSTRAINT orders_total_positive CHECK (total >= 0) NOT VALID;

ALTER TABLE orders VALIDATE CONSTRAINT orders_total_positive;
```

`NOT VALID` takes the lock, registers the constraint for new rows, and skips the scan. `VALIDATE CONSTRAINT` does the scan under a `SHARE UPDATE EXCLUSIVE` lock, which does not block reads or writes. Split across two migrations so the fast part and the slow part are not in the same deploy.

The same trick works for `NOT NULL`, which is usually the slow one:

```sql
ALTER TABLE orders ADD CONSTRAINT orders_email_not_null CHECK (email IS NOT NULL) NOT VALID;
ALTER TABLE orders VALIDATE CONSTRAINT orders_email_not_null;
ALTER TABLE orders ALTER COLUMN email SET NOT NULL;
```

On Postgres 12 and later the final `SET NOT NULL` notices the validated check and skips its own scan, so the whole thing stays cheap. The constraint can be dropped afterwards.

## Build indexes concurrently

```sql
CREATE INDEX CONCURRENTLY orders_customer_created_idx
  ON orders (customer_id, created_at DESC);
```

`CONCURRENTLY` builds without blocking writes, at the cost of taking longer and doing two passes over the table. Two things to know.

It cannot run inside a transaction block, so keep it out of any migration runner that wraps everything in `BEGIN`. And if it fails or is cancelled it leaves an invalid index behind, which takes writes but is never used by the planner. Find them and drop them:

```sql
SELECT indexrelid::regclass FROM pg_index WHERE NOT indisvalid;
```

Then retry. An invalid index that nobody notices is worse than no index: it looks like the index exists and quietly costs you write throughput.

## Backfill in batches, not in one statement

`UPDATE orders SET region = 'in' WHERE region IS NULL` on a large table is a long transaction, a huge amount of write amplification and a lock you did not intend. Do it in chunks:

```ts
let last = 0;
for (;;) {
  const { rowCount } = await db.query(
    `UPDATE orders SET region = 'in'
     WHERE id > $1 AND id <= $1 + 5000 AND region IS NULL`,
    [last],
  );
  if (!rowCount) break;
  last += 5000;
  await sleep(100);
}
```

The pause matters. Without it the backfill competes with live traffic for I/O and can push replication lag up. With it, the table is filled in minutes and nobody notices. Keyset by `id` rather than `LIMIT`/`OFFSET`, for the same reason as any other large scan: the offset version gets slower as it goes.

## Do not rename or retype in place

Renaming a column is instant and breaks every deployed version of your app that still uses the old name. Changing a type rewrites the table and breaks them too. Both are deploy-ordering problems pretending to be migrations.

The pattern that works is expand and contract: add the new column, write to both, backfill, move reads over, then drop the old one in a later deploy. It takes three deploys instead of one and it is the only version where a rollback is a config change rather than a restore.

## What I would tell someone starting today

1. **Every migration starts with `lock_timeout`.** Two seconds, retry on `55P03`. This one habit prevents most migration outages.
2. **Assume the lock is `ACCESS EXCLUSIVE` until you check.** A waiting exclusive lock blocks everything behind it, not just what it touches.
3. **Know which operations rewrite.** Adding a volatile default, changing a type and scanning for `NOT NULL` are the expensive ones.
4. **Use `NOT VALID` plus `VALIDATE`, and `CONCURRENTLY` for indexes.** Both trade a single long lock for two short ones.
5. **Backfill in batches with a pause.** And check for invalid indexes afterwards, because a failed concurrent build leaves one behind.

None of this is exotic. It is the difference between a migration you can run at 2pm on a Tuesday and one that needs a maintenance window and a prayer.
