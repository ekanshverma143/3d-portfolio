---
title: "Why your TTS sounds robotic on the phone"
description: "The same voice sounds warm in a browser and cheap on a call. What 8kHz mu-law removes, why prosody suffers without a listener, and how to test through the codec."
date: "2026-12-31"
id: 62
tags: ["Realtime voice", "Product engineering", "AI agents"]
---

You pick a voice that sounds excellent in the browser demo, put it on a phone call, and it turns into a call-centre recording from 2004. Same model, same text, same voice. The difference is everything between the model and the ear.

## The band is the first problem

A phone call is narrowband: 8kHz sampling, band-limited to roughly 300 to 3400Hz. Everything above 3400Hz is gone, and that band is where speech carries its presence: the difference between "s" and "f", the crispness of "t" and "k", the air in a voice.

Synthesised speech leans on that band more than human speech does, because a neural vocoder produces a clean, wide-band signal with sharp high-frequency detail. Remove the top half and what is left is the fundamental and the first formants, which is why it sounds muffled and slightly buzzy.

Then mu-law companding adds quantisation noise on top, non-uniformly, so quiet passages get proportionally more noise. A voice with careful dynamics sounds worse than a flatter one through this path.

None of that is fixable by turning the volume up. It is a band problem, and the fixes are choosing a voice for the band and testing in the band.

## Prosody suffers without a listener

In a browser, people are looking at a screen and listening closely. On a phone they are walking, driving, half-listening. A voice tuned for the first setting sounds rushed and flat in the second.

Three things help.

**Slower, with real pauses.** A speech rate 10 to 15% slower than the browser default, plus explicit pauses at clause boundaries, reads as clear on a phone and as slow in a demo. Tune it on a call, not on headphones.

**Shorter sentences.** Long sentences with nested clauses lose the listener halfway. This is a prompt and copy problem more than a voice setting, and it is the highest-leverage change: an agent that says one thing per sentence sounds composed on any codec.

**Falling terminals.** Rising intonation at the end of a statement sounds uncertain, and uncertainty on a phone reads as a machine. Ending statements with a falling contour, and questions with a rise, is the single prosody setting most worth testing.

## What people do instead, and why it fails

**Adding music or a "hold" bed.** It makes the narrowband problem worse, because the music occupies the same band as the voice and the codec allocates bits to both.

**Using the widest-band voice available.** A 48kHz studio voice is not better on an 8kHz line; it is the same voice after a low-pass filter, and the extra detail was never going to survive.

**Turning up the compression.** Loud and clipped is not clearer. Intelligibility on a phone comes from pauses and sentence length, not level.

**Testing on a softphone over office Wi-Fi.** The softphone may negotiate a wideband codec, so you hear a version of the audio your customers never get.

## Test through the actual path

The only test that counts is the one that goes through the codec your users have. For telephony that means: synthesise, encode to mu-law at 8kHz, decode, and listen. Not "listen to the TTS output", not "listen on a call from your desk over the company SIP trunk that negotiated G.722".

A quick loop with ffmpeg gets you most of the way:

```bash
# narrowband the way a phone line does
ffmpeg -i tts.wav -ar 8000 -ac 1 -c:a pcm_mulaw -f mulaw narrow.ulaw
ffmpeg -f mulaw -ar 8000 -ac 1 -i narrow.ulaw -ar 48000 playback.wav
```

Listen to `playback.wav`. If the voice is unintelligible there, it does not matter how it sounded before.

Then test the sentences your agent actually says, not a paragraph from a book. "Your appointment is confirmed for Tuesday the 30th at 4pm" is the sentence that has to survive, and it has more failure modes than a generic sample: a date, a weekday and a time, all of which must be heard correctly.

## The numbers that describe it

Two measurements are worth having, because "sounds robotic" is not actionable.

**Intelligibility on the real path.** Take twenty of your agent's actual lines, push them through the codec, transcribe them with a separate recogniser, and compare to the source text. The word error rate of your own voice, on a phone line, is a hard number for a soft problem.

**Time to comprehension**, informally: play a line to someone who has not seen it and ask them to repeat the date or the reference. If they need it twice, the line is too long or too fast, regardless of the voice.

## What I would tell someone starting today

1. **Choose the voice on the codec, not in the browser.** The demo and the phone are different products.
2. **Shorten the sentences before touching the voice settings.** It is the biggest and cheapest improvement.
3. **Slow down 10 to 15% and add pauses at clause boundaries.** Narrowband eats clarity, so give it back.
4. **Test with your agent's real lines through mu-law at 8kHz.** A generic sample hides the failures that matter.
5. **Do not add music.** It competes with the voice for the same narrow band.

A voice that sounds expensive in a browser and cheap on a call is not a bad voice. It is a voice chosen in the wrong room, and the room is measurable.
