---
title: "Why your timestamps are wrong"
description: "Store instants in UTC, keep offsets out of the database, and stop treating a timezone as a number. The timestamptz and JavaScript Date traps that break a booking or a daily report."
date: "2026-12-16"
id: 47
tags: ["Postgres", "Node.js", "Product engineering"]
---

An event shows at 6:30 PM for one user and 1:00 PM for another. A booking disappears an hour after a daylight-saving change. A daily report counts yesterday's orders under today. All three are the same mistake wearing different clothes: a timestamp was stored or compared without deciding what it meant.

Most of the time the fix is one rule, applied consistently. Here is the rule, then the traps that make it hard to follow.

## Rule one: an instant is stored in UTC, and that is the only place it lives

In Postgres, that means `timestamptz`. Not `timestamp`.

The name misleads people, so it is worth being precise about what it does. `timestamptz` does not store a timezone. It stores a UTC instant, and it renders that instant using the session's `TimeZone` setting. Two clients in different zones reading the same row see different clock times, which is exactly right: it is the same moment, shown locally.

`timestamp` (without time zone) stores a wall-clock reading with no anchor. `2026-12-16 09:00:00` in that column does not say where. Every comparison and every conversion has to guess, and the guess is usually the server's zone, which is usually UTC in production and the developer's laptop in local testing. That difference is where the "works on my machine" bugs come from.

```sql
-- right
created_at timestamptz NOT NULL DEFAULT now()

-- wrong for an instant
created_at timestamp NOT NULL DEFAULT now()
```

`now()` also has a subtlety worth knowing: it returns the transaction start time, so every row inserted in one transaction gets the same value. That is usually what you want. When you need the real clock, `clock_timestamp()`.

## Rule two: a timezone is not an offset

`+05:30` is not a timezone. It is one output of a timezone's rules on one date. Store the offset and you have frozen one day's answer.

India has no daylight saving, so IST is always +05:30 and people there can get away with storing the offset for years. London is +00:00 in January and +01:00 in July. New York moves twice a year. Store `+01:00` for a London user in July and their January reminders fire an hour late.

So when the wall-clock time matters, store the zone identifier too:

```sql
CREATE TABLE reminders (
  id          bigserial PRIMARY KEY,
  user_id     bigint NOT NULL,
  fire_at_utc timestamptz NOT NULL,
  local_time  time NOT NULL,
  zone        text NOT NULL   -- 'Asia/Kolkata', 'Europe/London'
);
```

You need this whenever the meaning is "9am their time": recurring reminders, business hours, daily digests, anything that has to survive a DST change. For a one-off event that happens at a fixed instant, the UTC timestamp alone is enough.

## Rule three: do the arithmetic in the zone, not in seconds

"Tomorrow at 9am" is not "now plus 24 hours". On a DST change day it is 23 or 25 hours, and adding 86,400 seconds lands you at 8am or 10am local. "One month later" is not 30 days either.

Calendar arithmetic has to happen in the zone:

```ts
import { DateTime } from "luxon";

// wrong: fixed offset, breaks on DST
const next = new Date(now.getTime() + 24 * 60 * 60 * 1000);

// right: calendar day in the user's zone
const next = DateTime.fromISO(now.toISOString())
  .setZone(user.zone)
  .plus({ days: 1 })
  .set({ hour: 9, minute: 0 })
  .toUTC()
  .toISO();
```

The library does not make it correct by itself. The correctness comes from doing the arithmetic in the zone the user lives in and converting to UTC at the edge.

## Rule four: format at the edge, never on the server

The server should send an instant. The client should render it.

```ts
// server: an ISO string with an offset, or epoch millis
res.json({ createdAt: row.created_at.toISOString() });

// client: format in the viewer's own zone
new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" })
  .format(new Date(createdAt));
```

Formatting on the server means picking one zone for every reader, and the one you pick is the server's. For an audience that is mostly in one country this hides for a while, and then someone travels or a client is abroad and the times look wrong to exactly one person, which is the hardest kind of bug to get reported.

## The JavaScript Date traps

`Date` is the reason a lot of this goes wrong, and three behaviours account for most of it.

```js
new Date("2026-12-16");            // UTC midnight
new Date("2026-12-16T00:00:00");   // local midnight
new Date(2026, 11, 16);            // local midnight, month is 11 for December
new Date("2026-12-16").getDate();  // 16 in IST, 15 in New York
```

A date-only string is parsed as UTC, a date-time string without an offset is parsed as local, and the month index starts at zero. So `new Date("2026-12-16")` in New York is the evening of the 15th, and a birthday or an invoice date stored that way is off by one for half the world. If a value has no time, treat it as a date and keep it as a string (`YYYY-MM-DD`) all the way to the database `date` column. Do not turn it into an instant.

`toISOString()` is always UTC, `getHours()` is always the runtime's zone. Mixing them in one function is how you get a timestamp that is right in the logs and wrong in the UI.

## The Postgres traps

`date_trunc('day', created_at)` truncates in the session timezone, not UTC. That is fine when the session zone is what you meant, and wrong when a report for Indian users is grouped by UTC days: an order placed at 3am IST on the 16th falls into the 15th. For a business-day report, say which zone you mean:

```sql
SET TIME ZONE 'Asia/Kolkata';
SELECT date_trunc('day', created_at) AS day, count(*)
FROM orders
GROUP BY 1
ORDER BY 1 DESC;
```

And `AT TIME ZONE` reads backwards until you use it a few times. On a `timestamptz` it returns the local wall-clock time in that zone. On a plain `timestamp` it does the reverse: it interprets the value as being in that zone and returns the instant. Same function, opposite direction, decided by the column type. Another reason to have only one column type for instants.

## Test with an awkward zone

Set your test environment to `Asia/Kolkata` and to `America/New_York` and run the suite. The first catches half-hour offsets, which break any code that assumes whole hours. The second catches DST, which breaks anything that adds a day as 86,400 seconds.

If a test only ever runs in UTC, it is not testing time.

## What I would tell someone starting today

1. **`timestamptz` for instants, `date` for dates, never `timestamp` for either.** Decide once per column and keep it.
2. **Store the zone id when wall-clock time matters.** An offset is a snapshot of a rule, not the rule.
3. **Do calendar math in the zone.** Days are 23 or 25 hours twice a year.
4. **Send instants, format on the client.** The reader's zone is the only one that matters for display.
5. **Group reports by a named zone.** UTC days and business days are different days.

Time looks like a formatting problem until it is a missing row in a report or a reminder that fired an hour early. The fix is boring and it is entirely in the column types and the boundaries, which is why it is worth doing once, properly, at the start.
