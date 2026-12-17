---
title: "Why your prompt stopped working after a model upgrade"
description: "Same code, same prompt, different output. Model aliases move under you, and the only defence is pinning versions and keeping an eval set that fails before your users notice."
date: "2026-12-17"
id: 48
tags: ["LLMs", "Evals", "Product engineering"]
---

The code did not change. The prompt did not change. On Tuesday it produced the JSON you wanted and on Wednesday it wrapped the same JSON in a markdown fence, or refused a request it used to answer, or started calling two tools in parallel where it used to call one. Something under you moved, and the something is the model.

Most providers offer two kinds of name. A floating alias points at whatever snapshot is current, and it changes when the provider says so. A pinned snapshot has a date in it and stays put until it is retired. If you are on the alias, you are running on a model that updates without a deploy, a changelog you might read, or a test that runs.

That is not a scandal. It is the deal: you get improvements for free, and you get behaviour changes for free too.

## A prompt is a program whose runtime changes

That is the frame that makes this manageable. Nobody would ship code against a language runtime that silently updated, yet a prompt is exactly that: instructions interpreted by a model whose weights, tokenizer and post-training can all change between calls a month apart.

Once you see it that way, the missing piece is obvious. You need a test suite for the prompt, the same as for the code. Not unit tests with exact strings, because generation is not deterministic, but a set of real inputs with properties that must hold: this one must return valid JSON with a `total` field, this one must call `search_orders` before answering, this one must refuse, this one must stay under 400 tokens.

I have written about building that set from real questions rather than invented ones in [Evals from real questions, against live data](/blog/evals-from-real-questions). The point here is different: the eval set is not only how you improve quality. It is how you find out that the ground moved, and it has to run on every model change whether or not you changed anything.

## What actually changes

Knowing the shape of the changes makes the failures faster to diagnose.

**Instruction following gets stricter or looser.** A new snapshot may refuse more, or follow a system prompt more literally, which breaks prompts that relied on the model quietly ignoring a stale instruction.

**Formatting drifts.** JSON wrapped in a code fence, a preamble before the answer, a trailing sentence after it. If your parser assumes the response starts with `{`, this is the failure you will see first.

**Tool choice changes.** A model that called one tool now calls two in parallel, or calls the same tool twice, or decides a tool is unnecessary. Any orchestration that counts steps or assumes ordering notices.

**Verbosity changes.** Longer answers cost more, and if you have a token budget or a UI with fixed height, both show it.

**The tokenizer can change.** A different tokenizer means the same text is a different number of tokens, which moves your context limits and your cost per call. Budgets calibrated on the old model are now wrong.

**Latency moves.** Usually down, sometimes up. Timeouts tuned to the old distribution start firing.

## Pin, then upgrade deliberately

Pinning is not about refusing upgrades. It is about choosing when the upgrade happens, so it happens with a test run and a rollback, not at 3am on a Wednesday.

```ts
// a dated snapshot, not the floating alias
const MODEL = process.env.MODEL_ID!; // e.g. "<model>-<yyyy-mm-dd>"
```

The cost of pinning is that snapshots get retired. That is a scheduled event with a date in the changelog, which is much better than an unannounced one: you get a deadline, and you can run the eval set the week before.

Then the upgrade is a small ritual:

1. **Read the changelog.** Behaviour changes are usually listed, and the ones that matter to you are often in a footnote.
2. **Run the eval set against both models.** Compare pass rates per case, not just the total. A 2% overall drop that is a 40% drop on your refund path is not a 2% problem.
3. **Look at the failures, not the scores.** Most are prompt assumptions you can fix in a line: "output only JSON, no code fences", "answer in under 150 words".
4. **Canary it.** Route a small share of traffic to the new snapshot, keep the old one for the rest, and compare the metrics you actually care about: parse failures, tool errors, escalations, cost per request, latency.
5. **Switch the pin and keep the old id in a config** so rolling back is a deploy of one value.

## Log what produced each answer

A regression you cannot attribute is a week of guessing. Every call should record the model id, the prompt version and the eval-set version, alongside the response.

```ts
await logCall({
  model: MODEL,
  promptVersion: PROMPT_V,
  requestId,
  latencyMs,
  inputTokens,
  outputTokens,
  parseOk,
});
```

`parseOk` and its friends are the cheap metrics that catch a model change before a person does. If the parse failure rate triples at 14:00, you want that on a graph, not in a support ticket.

Version the prompt as a value, not a string edited in place. When the failure rate moves, the first question is "did we change the prompt or did the model change", and without a version you cannot answer it.

## Do not rewrite the prompt on every release

The opposite failure is real too: chasing each new snapshot with a prompt rewrite, with no failing test to justify it. That is churn, and it makes the prompt a moving target that nobody can evaluate.

The rule I use: change the prompt when a specific eval case fails, or when a change makes the prompt measurably cheaper or faster at the same pass rate. Not because a release note sounds exciting.

## What I would tell someone starting today

1. **Pin the snapshot.** An alias is a promise of surprise.
2. **Treat the eval set as a regression suite.** Run it on every model change, including the ones you did not make.
3. **Log model id, prompt version and parse outcome on every call.** Attribution first, debugging second.
4. **Canary before switching.** A share of traffic on the new model is cheaper than an incident.
5. **Keep the old pin in config.** Rolling back should be a value change, not a code change.

A model upgrade is a dependency upgrade that ships itself. The teams that handle it well are not the ones with better prompts. They are the ones who can tell, within an hour, that something changed and which cases broke.
