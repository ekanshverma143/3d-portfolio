---
title: "Why your voice agent talks over the user"
description: "Barge-in needs echo cancellation, a VAD that ignores the agent's own voice, and a real cancel path through the model and the audio queue. Without all three it feels half-duplex."
date: "2026-12-22"
id: 53
tags: ["Realtime voice", "AI agents", "Product engineering"]
---

The user starts talking, the agent keeps going. Or the agent stops, waits a beat, and then answers its own last sentence. Either way the conversation feels like a walkie-talkie where someone forgot to release the button, and the user's first description of it is usually "it doesn't listen".

Interruption is one of those features that looks like a UI detail and is actually four subsystems agreeing with each other. Here is what has to be true for barge-in to work.

## The microphone hears the agent

The agent's own voice comes out of the speaker and goes straight back into the microphone. On a laptop with open speakers it arrives only slightly quieter, and to a voice activity detector it is indistinguishable from a person talking.

So the first requirement is echo cancellation, and where you get it depends on the transport.

In a browser, `getUserMedia` gives it to you, and it is on by default:

```js
const stream = await navigator.mediaDevices.getUserMedia({
  audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
});
```

Do not turn those off to "get raw audio" unless you have a reason. AEC on the client is tuned by the browser vendor against real devices, and reimplementing it is a project, not a flag.

On a phone call there is no browser, so the echo path is the carrier's and the handset's. Some of it is cancelled in the network, some in the device, and the rest arrives at your server. That is why voice agents on telephony need either server-side AEC or a headset, and why the same pipeline that works in a web app sounds like it is arguing with itself on a phone.

## The VAD has to know who is talking

Even with echo cancellation, a detector that fires on any energy will fire on the agent's own speech leaking through, on a cough, on road noise, on a door.

Three things make a VAD usable in this loop:

**Gate it by state.** While the agent is speaking, require a higher threshold, or require the speech to persist for 200ms before treating it as a barge-in. A single frame is noise; a person interrupting produces sustained speech.

**Use the reference signal.** If you have the agent's outgoing audio, correlate it with the microphone input. What matches the reference is echo; what does not is the user. This is the same idea as AEC, applied at the detector instead of the signal.

**Do not trust one frame.** Voice activity is a state machine with hysteresis: enter speech after N consecutive voiced frames, leave after M unvoiced ones. Without that, you get a stream of 40ms "utterances" that each cost a model call.

## The cancel path is the part people skip

Detecting the interruption is the easy half. The hard half is that by the time the user speaks, three things are already in flight: the model is streaming tokens, the TTS is synthesising, and audio chunks are queued in the player. Stopping one of them is not enough.

A barge-in has to do all of this, in order:

1. **Stop playback immediately.** Flush the audio queue and stop the current source. Every millisecond here is felt.
2. **Abort the model stream.** Cancel the request, not just ignore the response, or you keep paying for tokens nobody will hear.
3. **Cancel the TTS request** and drop any synthesised audio that has not played.
4. **Record what was actually heard**, not what was generated.

That fourth step is the one that produces weird conversations weeks later. If you store the full generated reply in the conversation history, the next turn's context contains sentences the user never heard. The model then refers to something it "said" that does not exist for the user, and the user says "what?", and the loop gets worse from there.

The fix is to track playback position and truncate the assistant message to what was played, or at least to the last complete sentence before the interruption:

```ts
// on barge-in
const heard = transcriptUpTo(playedMs); // words that actually reached the speaker
messages.push({ role: "assistant", content: heard });
```

Getting this right is the difference between an agent that recovers gracefully and one that seems to have a memory of a conversation you did not have.

## Make it fast enough to feel like an interruption

The number that matters is the time from the user's first syllable to silence. Under about 200ms reads as responsive. Over 400ms reads as the agent ignoring you, and people respond by talking louder, which makes the echo problem worse.

Measure it directly: log the timestamp of speech onset from the VAD and the timestamp when the player reported stopped. That is your barge-in latency, and it belongs on a graph next to the other voice metrics.

Most of the delay is not the model. It is the audio queue: 300ms of buffered audio plays out even after you decide to stop, unless you actually flush it. If your player holds a buffer for smoothness, that buffer is your barge-in latency.

## When half-duplex is the right answer

There is a simpler design: mute the microphone while the agent speaks. The conversation becomes turn-taking with no interruptions, which is worse for a natural feel and much better for reliability, especially on noisy telephony.

That is a legitimate product choice, and it is worth making explicitly. What is not legitimate is shipping something that looks full-duplex and is actually a race: the mic is open, the VAD sometimes fires on echo, and the behaviour depends on the user's speaker volume.

## How to test it

A speaker and a microphone in the same room is the test, and it is the only one that catches the echo path. Play the agent's audio out loud, keep the mic open, and assert that the agent does not interrupt itself. Then play a recorded interruption at different points in the reply, and assert that playback stops, the stream aborts, and the stored message matches what was heard.

Run it on a laptop with speakers, on a phone, and on a headset. They fail differently, and the laptop with open speakers is the one that finds the bug.

## What I would tell someone starting today

1. **Keep echo cancellation on.** The client's AEC is better than anything you will write this quarter.
2. **Gate the VAD by agent state.** A single loud frame is not an interruption.
3. **Cancel the whole pipeline.** Playback, model stream and TTS, in that order.
4. **Store only what the user heard.** Otherwise the context remembers a conversation that did not happen.
5. **Measure speech-onset to silence.** It is the only number that describes how the interruption feels.

Barge-in is not a feature you add at the end. It is a property of the pipeline, and it only works when the audio, the detector and the model all know who is allowed to be talking.
