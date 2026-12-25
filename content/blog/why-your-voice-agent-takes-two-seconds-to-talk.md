---
title: "Why your voice agent takes two seconds to start talking"
description: "Waiting for the whole reply before synthesising it doubles the wait. Sentence-by-sentence TTS, a first-chunk budget, and the clicks and broken prosody that chunking causes."
date: "2026-12-25"
id: 56
tags: ["Realtime voice", "LLMs", "Product engineering"]
---

The user stops talking, and two seconds later the agent starts. Nothing is obviously slow: the model's first token arrives in 300ms, the speech synthesis is fast, the network is fine. The wait is there because of the order of the steps, not the speed of any one of them.

## The wait is a queue you built

The obvious pipeline is: transcribe, wait for the model to finish, send the whole reply to the speech service, wait for the audio file, play it.

Add the parts up. The model takes 1.2 seconds to write a three-sentence reply. Synthesis takes 800ms for that text. Then playback starts. That is two seconds before the first sound, and none of the components is misbehaving.

The fix is to stop waiting for the whole reply. Both halves of the pipeline can stream: the model emits tokens continuously, and a speech service can synthesise a sentence in a few hundred milliseconds. If you synthesise the first sentence as soon as it exists, the user hears speech in roughly the time it takes the model to produce one sentence, not the whole answer.

## Cut on sentence boundaries

Chunking on a fixed token count cuts mid-phrase and the voice stumbles over the seam. Cut where a speaker would breathe:

```ts
const BOUNDARY = /([.!?])\s+|\n+/;

let buffer = "";
for await (const token of modelStream) {
  buffer += token;
  if (BOUNDARY.test(buffer) && buffer.trim().length > 12) {
    const sentence = buffer.trim();
    buffer = "";
    queue.push(sentence); // synthesised while the model keeps writing
  }
}
if (buffer.trim()) queue.push(buffer.trim());
```

Two details in that loop earn their place.

**A minimum length.** The first boundary after "Hi." is two characters, and synthesising it alone gives you a clipped, oddly emphatic greeting. A floor of about a dozen characters keeps short interjections attached to the sentence that follows.

**A maximum length.** A model that writes a 90-word sentence with no punctuation blocks the queue. Flush at a comma or at a word limit, accepting a slightly worse seam.

## The first chunk has a budget of its own

The number to optimise is time to first audio, and it is dominated by the first sentence. Two things help.

**Ask for a short opening.** A prompt instruction like "start with a sentence under twelve words" is worth a few hundred milliseconds every turn, and it reads better anyway.

**Do not pre-buffer much.** Players buffer to avoid underruns, and 300ms of pre-buffer is 300ms on the clock. Start with a small buffer and grow it if you hear gaps, not the other way round.

Then measure the two halves separately: model first token, and first audio byte out of the speech service. When the number regresses, you want to know which one moved.

## Chunking breaks two things, and both are fixable

**Prosody.** Each synthesis call starts fresh, so the voice resets its pitch and pace at every sentence. Short sentences in a row can sound like a list read aloud. Fewer, slightly longer chunks sound better and start later; it is the same latency trade as everywhere else. Two or three sentences per chunk is a reasonable middle.

**Clicks at the seams.** Concatenating encoded audio files produces a click at every join, because each file starts and ends mid-waveform with its own encoder delay. Decode to PCM first, concatenate the samples, and encode once for the transport:

```ts
const pcm = chunks.flatMap((c) => decodeToPcm16(c)); // same rate, mono
await player.write(pcm);
```

If you must keep encoded chunks, trim the encoder delay from each and crossfade a few milliseconds. It is fiddly, and it is the reason decoding first is the better default.

## What not to do

**Do not synthesise the whole reply and cache it.** Caching helps for repeated phrases and greetings, and it does nothing for the first turn of a new conversation, which is the one people judge.

**Do not use a slower, nicer voice for the first sentence and a fast one for the rest.** The switch is audible and it sounds broken.

**Do not start playback before you have the first chunk decoded.** Sending the first 100ms to the player and then waiting for the rest produces a stutter that is worse than a slightly later clean start.

## The budget I aim for

On a normal network, the numbers I want are: 150 to 300ms for the model's first token, 200 to 400ms for the first sentence to become audio, and under 500ms of player buffer. That puts the first sound under a second after the user stops talking, which reads as immediate in conversation.

If the total is over 1.5 seconds, the cause is almost always structural: waiting for the full reply, or synthesising the whole answer as one request.

## What I would tell someone starting today

1. **Stream both halves.** Model tokens into sentence chunks, sentences into synthesis, audio into the player.
2. **Cut on sentence boundaries with a floor and a ceiling.** Short chunks sound clipped, long ones block the queue.
3. **Optimise time to first audio, not total.** The first sentence is the whole experience of "fast".
4. **Decode before you concatenate.** Clicks at seams come from joining encoded files.
5. **Measure the two halves separately.** Otherwise every latency regression looks like the same problem.

A voice agent that answers in 200ms feels intelligent. The same agent answering in two seconds feels like it is thinking hard about whether to bother, and the difference is the order in which you waited.
