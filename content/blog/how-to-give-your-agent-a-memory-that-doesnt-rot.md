---
title: "How to give your agent a memory that doesn't rot"
description: "Storing everything and embedding it is how memory goes stale and wrong. Separate what happened from what is true, timestamp both, and let current state win."
date: "2027-01-01"
id: 63
tags: ["AI agents", "LLMs", "Product engineering"]
---

The first version of agent memory is usually a table of text and an embedding column. Every turn gets written down, every new request retrieves the top five similar rows, and it works beautifully for a week. Then the agent starts confidently repeating something that stopped being true a month ago, and the fix is not a better retriever.

Memory rots because two different things get stored in the same place: what happened, and what is true. Events are permanent and ordered. Facts change. A store that treats them identically will eventually retrieve a fact that has been superseded, with no way to know.

## Three kinds of memory, three rules

**Working context** is what the model sees right now: the system prompt, the recent turns, the current tool results. It is bounded by the window and it is rebuilt every turn. Its rule is that everything in it must be current or clearly labelled as history.

**Episodic memory** is the log of what happened: this call, this request, this decision, with a timestamp. It is append-only and it never contradicts itself, because two events on different days are both true. Its rule is retrieval by relevance and time, and it should be summarised rather than replayed.

**Durable facts** are the small set of things that are true about the user or the account right now: their timezone, their plan, their manager, their preferred contact method. Its rule is that each fact has one current value, a source, and a timestamp, and that a new value replaces the old one rather than sitting next to it.

Most broken memory is episodic and durable facts sharing a table. A summary of a conversation from three weeks ago ("the user is on the trial plan") is retrieved as if it were a fact, and the model has no reason to doubt it.

## Store facts as records, not sentences

A sentence is a bad unit for a fact, because you cannot update it. A record with fields can be superseded.

```ts
type Fact = {
  subject: string;      // "user:42"
  key: string;          // "timezone"
  value: string;        // "Asia/Kolkata"
  source: string;       // "user said so, call 8f2c"
  observedAt: string;   // when it was learned
  supersededAt?: string;
};
```

Now "the user is in London" does not compete with "the user is in India". The newer observation supersedes the older one, the old row stays for audit, and a query for current facts returns exactly one value per key.

This is more work than dumping text into a vector store, and it is the difference between memory that degrades and memory that improves.

## Timestamps and sources are not optional

Without a timestamp, a retrieved fact has no age, and the model will treat a three-week-old statement as current. Without a source, a wrong fact cannot be traced or removed.

Both belong in the retrieved text as well as the database. If the agent sees "timezone: Asia/Kolkata (stated 12 Dec, source: user message)", it can reason about staleness. If it sees "timezone: Asia/Kolkata", it cannot.

## Let current state beat memory

The most common failure is not a stale fact on its own. It is a stale fact competing with live data and winning, because the retrieval score was higher.

So the prompt needs an explicit precedence: tool results and live system state override anything remembered, and remembered facts override nothing. If the remembered value disagrees with the live one, use the live one and write the correction back.

That single rule fixes most of the "the agent insists on something that is not true" complaints, and it is a sentence in the system prompt plus one write-back path.

## Retrieve less, but deliberately

Retrieving the top five similar chunks on every turn has two costs: tokens, and the chance of pulling in something irrelevant that the model then treats as context.

Three retrievals are usually enough: the current durable facts for this subject, a summary of the last few interactions, and a search over episodes when the request looks like it refers to the past ("the thing we discussed last week"). The third should be triggered by the query rather than run every turn.

Summaries are worth more than raw logs here. A three-line summary of what happened in a session, written at the end with the model's help, is retrievable and readable. A raw transcript is neither.

## Write memory at the end, not during

Writing on every turn fills the store with noise: half-finished thoughts, corrections, the same fact restated four times. Write at a boundary instead: end of a session, end of a task, or when the user states something durable.

Then the write is a small extraction job with a clear prompt: what changed about this user or this account, what happened that is worth remembering, and what was superseded. That is a cheap model call, and it produces a store you can read.

## What I would tell someone starting today

1. **Separate events from facts.** One is a log, the other is current state, and they need different rules.
2. **Facts get a key, a value, a source and a timestamp.** Supersede, do not append.
3. **Put the age in the prompt.** The model cannot reason about staleness it cannot see.
4. **Live state beats memory, always.** Write the correction back when they disagree.
5. **Extract at boundaries.** Writing every turn produces a store nobody can use.

Memory is not a bigger context window and it is not a vector index. It is a small, maintained model of what is true, plus a log of what happened, and the agent is only as good as the difference between them.
