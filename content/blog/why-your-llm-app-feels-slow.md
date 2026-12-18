---
title: "Why your LLM app feels slow"
description: "Time to first token and tokens per second are two different problems with different fixes. Where the milliseconds go, why streaming changes perception but not cost, and what to measure."
date: "2026-12-18"
id: 49
tags: ["LLMs", "Observability", "Product engineering"]
---

A user asks a question and watches a spinner for four seconds before the first word appears, then reads the rest as it streams in. They call the app slow. Meanwhile the total time is the same as the batch version that nobody complained about, because there was nothing to watch.

That gap between "slow" and "feels slow" is the first thing to understand. There are two numbers in an LLM call, they have different causes, and mixing them up leads to fixes that do not help.

## The two numbers

**Time to first token (TTFT)** is the wait before anything appears. It is what makes an app feel unresponsive.

**Tokens per second** is the rate after that. It is what makes an app feel sluggish while it is already answering.

For a chat reply, TTFT matters most: a 300ms first token and 40 tokens per second feels instant. For a long document generation, the rate dominates: 80 tokens per second is four seconds per 300-token section, and no amount of caching fixes that.

Measure them separately or you will optimise the wrong one.

## Where TTFT goes

Three things happen before your first token.

**Queueing.** You are one of many requests against a provider's capacity, or your own GPU's batch. When you hit a rate limit, requests wait, and the wait lands entirely in TTFT. This is why p50 looks fine and p95 looks terrible: the tail is queueing, not compute.

**Prefill.** The model reads your whole prompt before it writes anything. Prefill scales with input length, so a 20,000-token context costs more to start than a 500-token one. This is the part prompt caching helps with, because a cached prefix skips the recompute.

**Network and overhead.** Your server, the provider's edge, TLS, retries. Usually tens of milliseconds, occasionally seconds when a retry fires. A retry on a 2-second timeout turns into a 4-second TTFT, and if you do not log retries you will never see it.

## Where the rest goes

After the first token, generation is sequential: one token per step, each step dependent on the last. That is why output rate is roughly constant per model and does not improve with a faster input.

The practical consequence: **output length is the main lever on total time.** Asking for three paragraphs instead of eight halves the time, and no infrastructure change comes close. Prompts that say "be concise" or set an explicit length limit are latency work, not style work.

## Streaming changes perception, not total

Streaming does not make the call faster. It makes the wait visible and useful, which is most of what "feels fast" means.

Two things to get right if you stream.

Stream the first token as early as you can, and do not buffer it. A proxy or a response wrapper that collects chunks and forwards them at the end turns a streaming UI into a slow one. That includes compression middleware and anything that buffers the body.

Show something during TTFT. A skeleton, the user's own question echoed back, a status line. A blank spinner for four seconds reads as broken; the same four seconds with visible progress reads as thinking.

## The fixes, in order of payoff

**Cap the output.** Set a max token limit that matches what the UI can show. A model asked for "a short answer" will still write 400 tokens.

**Shorten the input, or cache it.** If a long system prompt or a document is repeated across calls, prompt caching removes most of its prefill cost. The ordering matters: put the stable part first so the cache can hit.

**Use a smaller model where it passes.** Most classification, extraction and routing work does not need the largest model, and the small one is faster on both numbers. The eval set tells you whether it passes; guessing does not.

**Add concurrency, carefully.** If TTFT is dominated by queueing, more parallel capacity helps, up to the provider's limit. Past that, queueing gets worse, not better.

**Set timeouts that match the distribution.** A timeout shorter than p99 turns a slow response into a retry, and the retry is slower than the original would have been.

## What to log

Per call: TTFT, total time, input tokens, output tokens, retries, model, and whether the response streamed. Then look at them as distributions, not averages.

The averages hide the problem. A p50 TTFT of 600ms with a p95 of 6 seconds is an app that feels fine to most people and broken to the ones who hit the tail, and the tail is often the same users every time, because they are the ones with the long documents.

## One more thing: the client

Some of the slowness is not the model at all. A response that arrives quickly but renders in a list that re-sorts on every chunk, or a markdown parser that runs on the whole message on each token, turns a fast stream into a stuttering UI. Measure the client-side frame time before blaming the provider.

## What I would tell someone starting today

1. **Measure TTFT and tokens per second separately.** They have different causes and different fixes.
2. **Assume the tail is queueing.** Rate limits and retries show up as p95, not p50.
3. **Stream, and never buffer the first chunk.** Perceived speed is most of the experience.
4. **Control output length.** It is the largest lever on total time and it is free.
5. **Show progress during the wait.** A four-second wait with feedback is not the same product as a four-second blank screen.

Latency work goes wrong when it starts with the model. Start with the two numbers, find which one is bad, and the fix usually turns out to be a shorter prompt, a shorter answer, or a queue you did not know you had.
