---
title: "Why your transcription cuts words in half"
description: "Fixed-length audio chunks land in the middle of words, so the model hears half a phoneme and guesses. Endpoint on silence, overlap the windows, and commit only what you can trust."
date: "2026-12-24"
id: 55
tags: ["Realtime voice", "LLMs", "Product engineering"]
---

The transcript says "I need to can" and then, two seconds later, "cel my order". Or the first syllable of every sentence is missing. Or a sentence appears twice, worded slightly differently, because the same audio went to the model in two overlapping pieces.

All three are chunking bugs. Speech recognition works on windows of audio, and where you cut those windows decides how much of the transcript is guesswork.

## A fixed window cuts through words

The simplest streaming design is to send five seconds of audio every five seconds. It has the appeal of a metronome and one flaw: five seconds lands wherever it lands, and a person speaks continuously, so the cut is usually inside a word.

The model receives a fragment that starts mid-phoneme. It has no choice but to guess, and it guesses from context, which is why the errors are plausible rather than obvious. "Can" and "cancel" are both valid continuations; only one was said.

The same cut at the end of the window loses the tail of the last word, which is how you get sentences that trail off.

## Endpoint on silence, not on a timer

The fix is to cut where the speaker pauses. That means voice activity detection with an endpointing rule: the utterance ends after N milliseconds of silence.

Three parameters matter.

**The silence threshold** has to be above the noise floor. On a quiet microphone, 300ms of silence is a clear end. On a phone call with road noise, the "silence" never arrives and the utterance runs on until a maximum length.

**The trailing silence window** trades latency against accuracy. 500ms is the common default: long enough to not cut a thinking pause in half, short enough that turn-taking still feels like a conversation. Shorter feels snappier and cuts people off mid-thought; longer feels polite and slow. It is a product decision as much as a technical one, and it should be one number in a config, not scattered through the code.

**A maximum utterance length** is still needed, because someone will talk for two minutes without pausing. When the cap hits, cut at the quietest point in the last second rather than at the exact limit, and accept that the model will see a partial word.

```ts
// endpointing sketch
const END_SILENCE_MS = 500;
const MAX_UTTERANCE_MS = 15000;

if (silenceMs >= END_SILENCE_MS || utteranceMs >= MAX_UTTERANCE_MS) {
  flushUtterance();
}
```

## If you must overlap, dedupe on time, not text

Some pipelines send overlapping windows anyway, usually to avoid losing the boundary word: 4 seconds of audio with 500ms of overlap, so no word is cut without a second chance to be heard whole.

The overlap creates a different problem. Both windows produce text for the same audio, and the two transcripts are not identical: punctuation differs, casing differs, and the model may transcribe "twenty five" as "25" in one and "twenty-five" in the other.

String matching to dedupe will fail on exactly the cases you care about. The reliable approach is to keep token timestamps and commit only tokens whose time falls outside the overlap, or to commit the earlier window's text and discard the overlapping region of the later one entirely.

If your ASR does not return timestamps, do not build overlap. The duplicate text will be worse than the occasional cut word.

## Partials are for the UI, finals are for the record

Streaming recognisers usually return two kinds of result: partial hypotheses that change as more audio arrives, and a final transcript for a completed segment.

Use partials to show the user something happening, and never to drive logic. A partial is a guess that gets revised, and an agent that acts on "cancel my" before the "order" arrives will cancel something.

The rule: partials for display, finals for decisions, and a final only after the endpoint fires. If your pipeline has no notion of final, add one before you add features.

## The phone makes all of this harder

Telephony brings three problems at once. The band is narrow, so fricatives arrive as noise. The line carries comfort noise and codec artefacts that an energy-based VAD reads as speech. And there is no browser to do the cleanup.

Two adjustments help: a hangover window, so the VAD keeps the utterance open for a beat after energy drops rather than flickering, and a minimum speech duration, so a 120ms burst of line noise does not start an utterance at all.

Model-based VAD handles noisy telephony better than an energy threshold, and it costs a few milliseconds. On a phone line, it is usually worth it.

## Measure it with a reference

The useful metric is not word error rate over a clean studio recording. It is how often a word is cut, which you can approximate cheaply: take the last token of each final transcript and check whether it ends in a way that suggests a truncation, or compare against a batch transcription of the same audio.

A batch pass over a recorded call is the reference. If the streaming transcript is missing the first syllable of every utterance, the bug is at the start boundary. If it is missing the last word, the endpoint is firing early. If words are duplicated, the overlap dedupe is wrong. The pattern of errors names the cause.

## What I would tell someone starting today

1. **Never cut on a fixed timer.** Cut on silence, with a maximum length as a backstop.
2. **Make the trailing silence one config value.** It is the main trade between feeling interrupted and feeling slow.
3. **Overlap only with timestamps.** Without them, dedupe is guesswork.
4. **Partials for the UI, finals for decisions.** Acting on a partial is how an agent cancels the wrong thing.
5. **Tune for the phone separately.** Comfort noise and a narrow band break rules that work in a browser.

Transcription quality is usually blamed on the model. In a streaming pipeline it is more often the boundary, and the boundary is something you control with two numbers and a state machine.
