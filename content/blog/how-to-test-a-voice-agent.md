---
title: "How to test a voice agent"
description: "Calling it yourself is not a test. Audio fixtures for the pipeline, a simulated caller for the conversation, and the five numbers that tell you whether it works."
date: "2026-12-27"
id: 58
tags: ["Realtime voice", "Evals", "Product engineering"]
---

The way most voice agents are tested is that someone calls the number and talks to it. That finds the obvious breakage and nothing else: it does not run on every deploy, it does not cover the accent or the noisy car or the person who interrupts twice, and it cannot tell you whether last week's change made things better or worse.

Voice is harder to test than text because the input is continuous and the output is timing-sensitive. That does not make it untestable. It makes it four kinds of test, each cheap on its own.

## Layer one: fixtures at the edges

The cheapest tests do not involve a conversation at all.

**Transcription fixtures.** A set of short recordings with known transcripts, covering your actual domain vocabulary, a noisy sample, a phone-line sample and two accents. Run them after any change to chunking, VAD or the audio path. Assert on word error rate per fixture rather than exact strings, because casing and punctuation will vary.

**Audio format fixtures.** A one-second 1kHz tone at each rate the pipeline handles, pushed through every conversion. Assert the output is still a tone of the same duration. This catches the resampling and header bugs from [Why your voice agent audio sounds wrong](/blog/why-your-voice-agent-audio-sounds-wrong) in a test that runs in milliseconds.

**Synthesis fixtures.** A sentence in, audio out, and an assertion that the duration is within a sensible range for its length. A TTS call that returns 200ms of audio for a ten-word sentence is a silent failure that only shows up as "the agent is ignoring me".

These three catch most format and plumbing regressions, and they cost nothing to run.

## Layer two: replay the pipeline

Record a caller: one file per turn, with the expected outcome. Then feed the files into the full pipeline as if they were live audio, capture the agent's audio and its tool calls, and assert on behaviour rather than wording.

What to assert:

- The right tool was called with the right arguments.
- The agent's reply contains the required information (a time, a price, a confirmation code), not an exact string.
- Time to first audio stayed under the budget.
- No barge-in was falsely triggered by the agent's own audio.
- The conversation ended in the expected state.

That last one is the one that matters most and is the one people skip. A call that sounds perfect and leaves the booking unconfirmed is a failure.

Replay is deterministic enough to run in CI if you pin the model and keep the assertions loose. When a model upgrade changes the wording, the assertions still pass; when it stops calling the tool, they fail, which is exactly the signal you want.

## Layer three: a simulated caller

Replay tests one path. A simulated caller explores the paths you did not think of.

The setup is a second model playing the person on the phone, given a goal, a personality and constraints: "You want to move Thursday's appointment to next week. You are in a hurry. You will interrupt once if the agent takes too long. You do not know your booking reference."

Run twenty of those, with different goals and personalities, and score each conversation on whether the goal was achieved, how many turns it took, and whether the agent looped or stalled. This is where you find the failure modes that no hand-written script covers: the agent that asks for the same detail twice, the one that cannot recover from a misheard name, the one that ends the call without confirming.

Two cautions. Simulated callers are optimistic, because they are patient and articulate in a way real people are not, so treat a 100% pass rate as a weak signal. And they cost tokens, so cap the number and run them nightly rather than on every commit.

## Layer four: a sample of real calls

Everything above is a model of reality. Real calls are reality, and a weekly sample of twenty recordings, listened to or transcribed and reviewed, catches what the simulations miss: the background noise you never modelled, the person who speaks Hindi and English in one sentence, the phone that echoes.

The review needs a short rubric: did it understand, did it do the task, did it sound acceptable, how long did it take. Twenty calls a week is enough to spot a trend.

## The five numbers

If you track nothing else, track these.

1. **Word error rate on your domain fixtures.** Accuracy is the input to everything else.
2. **Task success rate.** The only number that describes whether the product works.
3. **Time to first audio.** The number users experience as responsiveness.
4. **Barge-in latency**, from speech onset to silence. Under 200ms, or it feels like being ignored.
5. **Drop or abandonment rate per turn.** Where conversations die tells you which part to fix.

All five per release, with the previous release beside them. A change that improves latency and drops task success is not an improvement.

## Make the harness cheap to run

The reason voice tests do not get written is that they look expensive. They are not, if you build them in this order: fixtures first, because they are minutes of work, then replay for the two or three flows that matter, then simulated callers once a week.

Keep the recordings in the repo with their expected outcomes, small and mono, and treat them as part of the code. A voice pipeline without fixtures is a pipeline where every regression is discovered by a user.

## What I would tell someone starting today

1. **Fixtures at the edges first.** Transcription, format and synthesis tests catch most regressions for almost no effort.
2. **Replay the pipeline and assert on behaviour.** Tool calls and final state, not exact words.
3. **Use a simulated caller to explore.** Twenty runs a night finds the loops.
4. **Review real recordings weekly.** The simulation is a model of reality and it is optimistic.
5. **Track five numbers per release.** Accuracy, success, first audio, barge-in, abandonment.

A voice agent is a distributed system with a microphone attached. Test it like one, and the "it worked when I called it" conversation stops happening.
