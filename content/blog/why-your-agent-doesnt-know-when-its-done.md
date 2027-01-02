---
title: "Why your agent doesn't know when it's done"
description: "Finished but still working, or confident and wrong. Completion has to be a checkable predicate in code, not a judgement the model makes about itself."
date: "2027-01-02"
id: 64
tags: ["AI agents", "LLMs", "Product engineering"]
---

An agent that runs for twenty steps and then does one more is annoying. An agent that announces it has finished when it has not is expensive, because someone trusts the message and stops checking.

Both come from the same gap. The agent has no definition of done that anything can verify, so it has a feeling of done, and feelings about one's own work are exactly what a language model is worst at.

## Done is a predicate, not a sentence

The first fix is to write down what finished means, in a form that can be evaluated without asking the model.

Not "the user's booking is handled", but:

- A row exists in `bookings` with the chosen slot.
- The confirmation email was accepted by the provider (an id came back).
- The calendar event has the right start and end.
- The user has been told the reference.

Each of those is a check. Some are a database query, some are a field on a tool result, some are the presence of a message. None require an opinion.

```ts
type Criterion = { name: string; check: (ctx: Ctx) => Promise<boolean> };

const done: Criterion[] = [
  { name: "booking-row", check: async (c) => !!(await c.db.booking(c.state.bookingId)) },
  { name: "email-sent", check: async (c) => Boolean(c.state.emailId) },
  { name: "user-told", check: async (c) => c.state.confirmationShown },
];
```

The loop ends when every criterion returns true. Until then, whatever the model says, the task is not done.

## Separate the worker from the verifier

Models are optimistic about their own output. Asked "did you finish", they answer from the transcript, which reads like a success story, because that is how they wrote it.

A second call with a narrow job fixes most of this: give the verifier the criteria and the evidence, and ask for one thing per criterion. Not "is this complete", but "does the bookings table contain a row for this slot, according to this tool result".

Two rules make the verifier useful. It sees evidence, not intentions: tool results and database rows, not the worker's summary of them. And it runs before any irreversible step, so a false "done" costs a retry rather than a wrong email.

## Budgets stop the runaway

The other failure is an agent that never finishes because it keeps finding one more thing to check. Step budgets are the blunt fix and they work:

- A maximum number of model turns.
- A maximum wall-clock time.
- A maximum spend per task.
- A maximum number of retries per tool.

When a budget hits, the agent does not stop silently. It produces a partial result: what was completed, what was not, and what the next step would have been. That message is more useful than either a false success or silence.

## Make progress visible

An agent that keeps a plan with items marked done has a natural completion condition: all items done, or explicitly abandoned. That is a stronger signal than a counter, because it distinguishes "finished everything" from "ran out of steps".

The plan also helps the model. A model that can see three of five items complete tends to work on the remaining two rather than re-doing the first three, which is a failure mode that eats tokens and looks like confusion.

## Say what actually happened

The last step of any agent is a report, and the report has to be honest about the difference between done and attempted.

A template that works:

- What was completed, with the identifier a human can check.
- What was not completed, and why.
- What is uncertain, and what would resolve it.
- What the next action is, if any.

This is the part that makes an agent trustworthy. A user who gets "I could not confirm the email went out, here is the booking id" can finish the job in ten seconds. A user who gets "all done" and finds out later that it was not will stop using the agent.

## Measure the two failure rates

Two numbers, tracked separately:

**Premature completion.** The agent said done and a criterion was false. This is the expensive one. Sample it: take finished tasks, re-run the criteria, and count the misses.

**Runaway.** The task hit a budget without finishing. This is the annoying one, and it usually points at an unclear criterion or a tool that keeps returning partial data.

Together they tell you whether the problem is optimism or ambiguity. A high premature rate with low runaway means the criteria are too loose. High runaway with low premature means the task is not actually checkable yet.

## What I would tell someone starting today

1. **Write done as checks, not as a description.** If a criterion cannot be evaluated in code, it is not a criterion.
2. **Verify with evidence, in a separate call.** The worker's summary is not evidence.
3. **Put budgets on turns, time and spend.** Then make the stop produce a partial report.
4. **Keep a plan with items.** All items done is a better signal than a feeling.
5. **Report what happened, including what did not.** The honest partial beats the confident wrong.

An agent that knows when it is done is mostly an agent with a small list of things that must be true. The model still does the work; the definition of finished belongs to the code.
