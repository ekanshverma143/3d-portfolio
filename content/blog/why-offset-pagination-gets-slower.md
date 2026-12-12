---
title: "Why your offset pagination gets slower with every page"
description: "Page 1 is instant and page 500 takes eight seconds on the same query. What OFFSET actually makes the database do, and the keyset query and index that fix it."
date: "2026-12-12"
id: 43
tags: ["Postgres", "Node.js", "Product engineering"]
---

Page one loads in 40ms. Page five hundred takes eight seconds, on the same query, against the same index. Nothing changed except the number in the URL, and the number is the problem.

`OFFSET 10000` does not mean "skip ahead". It means "produce ten thousand rows and throw them away". The database still walks the index, still reads the rows, still sorts or filters them, and then discards the first ten thousand before returning the twenty you asked for. Every page you advance costs more than the one before it, linearly, forever.

At small numbers you never notice. At ten thousand rows the query is doing five hundred times the work of page one, and somewhere around there the planner decides the index walk is not worth it and switches to a sequential scan, which makes it worse.

## The other half of the problem

Slow is the symptom people notice first. The correctness bug is worse.

If rows are being inserted or updated while someone pages through, the window shifts under them. A row inserted above the current offset pushes everything down by one, so the next page repeats a row that was already shown. A row deleted above the offset pulls everything up, so one row is skipped entirely and never seen.

That is not a database bug. It is what "skip the first N rows of a changing list" means. Any list sorted by something that is not unique has this problem too: two rows with the same `created_at` can swap order between queries, and the boundary lands in a different place.

## Keyset pagination

The fix is to stop asking for a position and start asking for "everything after this row". That is a `WHERE` clause, which the index can seek to directly.

```sql
-- before
SELECT id, title, created_at
FROM posts
ORDER BY created_at DESC
LIMIT 20 OFFSET 10000;
```

```sql
-- after
SELECT id, title, created_at
FROM posts
WHERE (created_at, id) < ($1, $2)
ORDER BY created_at DESC, id DESC
LIMIT 20;
```

The parameters are the last row of the previous page: its `created_at` and its `id`. The row-value comparison `(created_at, id) < (a, b)` means "older than that row, or the same timestamp with a smaller id", which is exactly the ordering you want and handles ties without skipping anything.

Two details matter more than they look.

**Always add a unique column as the tiebreaker.** `created_at` alone is not unique, and a sort key that is not unique cannot define a stable boundary. `id` makes the ordering total.

**The index has to match the sort.** For the query above:

```sql
CREATE INDEX posts_created_id_idx ON posts (created_at DESC, id DESC);
```

If the index is ascending and the query descends, Postgres can still walk it backwards, which is fine for a single column but gets awkward with mixed directions. Match it and stop thinking about it.

## What the numbers look like

On a table with a few million rows, the offset query at page 500 reads half a million rows to return twenty. `EXPLAIN (ANALYZE, BUFFERS)` shows it plainly: a high `rows removed by filter`, thousands of shared buffer hits, and a runtime that grows every time you test a deeper page. The keyset query reads twenty rows plus one index seek, so its plan and its timing look the same on page 1 and page 500,000.

That predictability is the real win. Not just faster, but flat: no page is the slow page, so no page needs a special case, a cache or a timeout.

## The API shape

The cursor is the last row's sort values, encoded so the client cannot usefully edit them:

```ts
const cursor = Buffer.from(JSON.stringify([row.created_at, row.id])).toString("base64url");

// next request
const [ts, id] = JSON.parse(Buffer.from(req.query.cursor, "base64url").toString());
```

Return `nextCursor` alongside the page, and `null` when the page came back short. That is a simpler contract than page numbers: the client never does arithmetic, and the server never trusts an offset it was handed.

The thing you lose is jumping to page 37. For an infinite scroll, a feed, an activity log or a "load more" button, nobody wanted that anyway. For a table with page numbers in the footer, you have to decide: keep the numbers and accept the cost, or drop them. Most admin tables do not need page 37 either, and the ones that do usually want a filter instead.

## The count query

`SELECT COUNT(*)` over the same filter is the other half of the slowdown, and it gets worse as the table grows because it cannot stop early. If the UI shows "1,284 results", someone is paying for that number on every page load.

Options, in order of preference: drop the number; show "1,000+" and count with a `LIMIT`; or cache the count and refresh it on a schedule. What not to do is run an exact count on every request and then wonder why the list endpoint is slow.

## When OFFSET is fine

I still use it. A table with 300 rows and an admin screen that shows 25 at a time will never have this problem, and page numbers are the right control there. The rule I use: if the deepest realistic offset is under a few thousand rows, keep it simple. If the list grows without bound, which describes every feed, log and event table, start with keyset.

Migrating later is easy if the sort is already `(created_at, id)` and the index exists. Migrating when the sort is by a computed relevance score is not, so decide the sort key before the table gets big.

## What I would tell someone starting today

1. **OFFSET is a cost, not a shortcut.** It pays for every row it skips, every time.
2. **Sort by something unique.** A non-unique sort key has no stable page boundary, so rows repeat and vanish.
3. **Use row-value comparison.** `(created_at, id) < (?, ?)` handles ties without a second `WHERE` clause and without a gap.
4. **Match the index to the order.** Then check the plan once at a deep page, not only at page one.
5. **Do not count on every request.** The total is usually the slower query, and often nobody needed it.

Pagination looks like a UI detail until the table grows. By then the shape of the query is baked into every client, so it is worth getting right when the table is still small enough that nobody cares.
