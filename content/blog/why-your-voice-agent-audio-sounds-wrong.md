---
title: "Why your voice agent audio sounds wrong"
description: "48kHz in the browser, 16kHz at the model, 8kHz mu-law on the phone. Where each conversion goes wrong, and how to catch a rate mismatch before a user hears a chipmunk."
date: "2026-12-23"
id: 54
tags: ["Realtime voice", "Product engineering", "Node.js"]
---

The transcription keeps missing words. The agent sounds muffled on a phone call but fine in the browser. One recording plays too fast and another too slow, and nobody touched the audio code. All of it comes from the same place: a voice pipeline is a chain of format conversions, and every hop is an opportunity to lie about the sample rate.

## The five formats in one pipeline

A single turn passes through at least these:

- **The microphone.** A browser captures at 48kHz, often stereo, as 32-bit floats.
- **The speech model.** Usually 16kHz mono, 16-bit integers.
- **The phone network.** 8kHz, mu-law companded, mono.
- **The text-to-speech output.** Frequently 24kHz.
- **The speaker.** Back to 48kHz, because that is what the device plays.

Every arrow between those is a conversion, and each one has a rule that is easy to break in a way that still produces audio, just wrong audio.

## Dropping samples is not resampling

The fastest way to get from 48kHz to 16kHz is to keep every third sample. It is also wrong: it aliases. Everything above 8kHz folds back into the audible band as a whistle or a harsh edge, and speech recognition accuracy drops for reasons that are invisible in the waveform.

Resampling means low-pass filtering first, then decimating. Use a library that does it properly: `libsamplerate` or `soxr` on the server, an `OfflineAudioContext` with a target rate in the browser.

```js
// browser: 48k -> 16k with the browser's own resampler
async function to16k(chunks, inRate = 48000) {
  const frames = chunks.reduce((n, c) => n + c.length, 0);
  const inBuf = new AudioBuffer({ length: frames, sampleRate: inRate, numberOfChannels: 1 });
  let off = 0;
  for (const c of chunks) { inBuf.copyToChannel(c, 0, off); off += c.length; }

  const out = new OfflineAudioContext(1, Math.ceil(frames * 16000 / inRate), 16000);
  const src = out.createBufferSource();
  src.buffer = inBuf;
  src.connect(out.destination);
  src.start();
  return (await out.startRendering()).getChannelData(0);
}
```

If you resample by hand, the filter is not optional. The aliasing it prevents is exactly the band the model needs for consonants.

## Floats and integers are not interchangeable

Browsers give you `Float32Array` samples in the range -1 to 1. Most speech APIs want 16-bit integers. Getting this wrong produces two recognisable failures:

**Float values written as int16.** Every sample outside -1 to 1 wraps, and you get white noise. It is loud, so it is usually caught immediately.

**Int16 values treated as floats, or scaled twice.** Quiet, distorted, or clipped. This one survives testing because it still sounds like speech, just bad speech, and the model's accuracy drops a few points rather than to zero.

Convert deliberately:

```js
const pcm16 = Int16Array.from(float32, (s) =>
  Math.max(-1, Math.min(1, s)) * 0x7fff
);
```

The clamp matters. A hot microphone can exceed 1.0, and without the clamp the wrap is a click.

## 8kHz is not just a lower rate

Telephony is 8kHz mu-law: companded, 8-bit, and band-limited to about 3.4kHz. That band carries vowels well and fricatives badly, so "s" and "f" and "th" arrive as mush. This is why the same model that transcribes a browser recording perfectly does worse on a phone call, and why the fix is not a bigger model.

Two practical consequences. Convert mu-law to linear PCM before any processing that assumes linear samples, and do it at 8kHz, not by pretending it is 16k. And expect to need better prompts or a domain vocabulary for telephony, because the information really is missing.

A rate lie here is audible: 8kHz audio played as 16kHz is a chipmunk, and 16kHz played at 8kHz sounds like a slowed-down record. Both mean a header or a config is wrong, not that the audio is corrupted.

## Stereo to mono is not "take the left channel"

Taking one channel works when the two are identical. It fails when they are not, which happens with any stereo microphone, and it fails badly when they are out of phase: the useful signal cancels.

Average the channels, and check for the phase case if the result sounds hollow.

## Endianness and headers

Raw PCM has no header, so the receiver assumes a byte order. Little-endian is the common default on x86 and in WAV; network protocols sometimes specify big-endian. Sending the wrong one turns speech into loud static, which at least fails fast.

The subtler one is a WAV header that says 16000 while the samples are 48000. Everything downstream trusts the header, plays it three times too fast, and the transcription is garbage that looks like a model problem.

## Frame sizes and latency

Audio travels in frames. 20ms is the usual compromise: small enough for low latency, large enough that the per-frame overhead is negligible. 100ms frames add 100ms of delay to every turn, which is a big chunk of a voice agent's latency budget.

Very small frames have the opposite problem: at 5ms, the overhead of headers and scheduling starts to dominate, and some codecs do not support them.

## The check that catches all of it

Log three numbers for every buffer that crosses a boundary: declared sample rate, sample count, and duration in milliseconds. Duration is the invariant. A one-second recording must be 1000ms at every hop, and the moment it is not, you have found the bug without listening to anything.

```js
const ms = (samples, rate) => (samples / rate) * 1000;
console.log({ rate, samples, ms: ms(samples, rate) });
```

Then a tone test: generate a 1kHz sine at a known rate, push it through the pipeline, and confirm the output is still 1kHz and the same duration. A tone makes a rate error obvious in a way that speech does not.

## What I would tell someone starting today

1. **Pick one internal format.** 16kHz mono PCM16 is the usual choice. Convert at the edges, nowhere else.
2. **Resample with a filter, never by dropping samples.** Aliasing costs accuracy and is invisible until you measure it.
3. **Clamp floats when converting to int16.** A hot mic should clip, not wrap.
4. **Treat mu-law as its own world.** 8kHz companded audio is not a smaller version of 16kHz PCM.
5. **Log rate, samples and duration at every boundary.** The duration is the invariant, and it is the fastest bug detector in the pipeline.

Audio bugs are unpleasant because they sound like quality problems. Most of them are arithmetic, and the arithmetic is checkable without listening to a single second.
