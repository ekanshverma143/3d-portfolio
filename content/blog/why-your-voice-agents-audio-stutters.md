---
title: "Why your voice agent's audio stutters"
description: "Gaps and robotic dropouts are a buffer problem, and the buffer is a trade between smoothness and delay. Jitter, clock drift, underruns and the numbers to watch."
date: "2026-12-26"
id: 57
tags: ["Realtime voice", "Product engineering", "Observability"]
---

The agent's voice plays, then clips out for a syllable, then continues. It happens more at the start of a call, more on mobile, and more when the machine is busy. Nobody can describe it precisely, so it gets logged as "audio glitch" and left alone.

It is almost always the buffer between arriving packets and the speaker, and the buffer is a straight trade: enough to absorb the network's irregularity, small enough not to add delay to a conversation.

## Packets do not arrive evenly

Audio is sent in 20ms frames. On the wire they arrive at 20ms, 34ms, 12ms, 41ms, in bursts and gaps, because that is what queues do. A player that writes each packet to the speaker the moment it arrives will run dry during a gap, and running dry is a dropout.

The jitter buffer collects packets and releases them on a steady clock. Its size is the maximum irregularity it can absorb:

- **Too small:** underruns, which are the clicks and gaps.
- **Too large:** delay, which in a conversation is worse than a small glitch.

For speech, a target of 60 to 120ms is the usual range. Below 40ms you will hear the network; above 200ms people start talking over the agent because it feels slow to respond.

## Clock drift is the slow failure

The sender's audio clock is not exactly 48000Hz, and the player's is not either. Two crystals nominally at the same rate differ by tens of parts per million, which sounds negligible and is not: over a ten-minute call, that is tens of milliseconds of drift.

The symptom is distinctive. The call is fine for two minutes, then the buffer slowly empties or slowly fills. Empty means periodic dropouts that get more frequent. Full means the delay grows until someone notices the lag.

The fix is drift correction: nudge the playback rate by a fraction of a percent, or drop or insert a single sample occasionally. Resampling by 0.05% is inaudible; dropping a whole 20ms frame is not.

If your player does not do this, a long call will always drift. Short calls hide it, which is why demos look fine.

## The other three causes

**Packet loss.** Realtime audio does not retransmit; a lost packet is gone, and the decoder fills the gap with a prediction. One lost packet is a soft blip. Bursts of loss sound like the voice is being shredded. In-band FEC or a redundant copy of the previous frame helps, at the cost of bitrate.

**CPU starvation.** Decoding on the main thread of a busy app means the audio callback arrives late. This is why the stutter correlates with scrolling, rendering or a garbage collection pause. Move decode and playback scheduling off the main thread.

**Multiple conversions.** Every decode and re-encode adds a little delay and a little distortion. A pipeline that goes PCM to Opus to PCM to mu-law to PCM is doing three conversions where one would do.

## Diagnose by the pattern

The timing of the stutter names the cause, which saves a lot of guessing.

| Pattern | Likely cause |
| --- | --- |
| Gaps in the first two seconds, then clean | Pre-buffer too small |
| Periodic gaps that get worse over minutes | Clock drift |
| Gaps during UI work or heavy requests | CPU starvation on the audio thread |
| Random dropouts, worse on mobile data | Packet loss and jitter |
| Constant soft distortion, no gaps | Level or format problem, not buffering |

Log the buffer level once a second. A flat line is healthy, a sawtooth is underrun and refill, a slow ramp is drift. That one graph answers the question faster than any amount of listening.

## Sizing it in practice

Start with a 200ms pre-buffer at the beginning of a call, then adapt downward to a target of 80 to 100ms once the stream is stable. Adapting down is safe because you can always grow again; starting small is not, because the first seconds are when the network is least predictable and the user is most attentive.

Then cap it. An adaptive buffer with no ceiling will happily grow to a second on a bad network and make the agent feel slow, which is a worse failure than a glitch.

## What not to do

**Do not fix stutter by adding a fixed 500ms buffer.** It removes the gaps and adds half a second to every turn, which users experience as the agent being slow to respond.

**Do not re-encode at every hop.** Pick one format between services and convert at the edges.

**Do not ignore it because it is intermittent.** Intermittent audio problems are the ones that make people stop using a voice product, and they are invisible in logs unless you log the buffer.

## What I would tell someone starting today

1. **Buffer, do not play on arrival.** 60 to 120ms for speech, adaptive with a ceiling.
2. **Handle clock drift.** Long calls will drift, and the symptom looks like a network problem.
3. **Keep decoding off the main thread.** CPU starvation sounds exactly like packet loss.
4. **Log buffer level once a second.** Sawtooth, ramp or flat tells you the cause.
5. **Pre-buffer generously at the start, then tighten.** The first two seconds set the impression.

Audio that stutters is not a mysterious quality issue. It is a queue that is too short, too long, or not being corrected, and all three are visible in one number if you write it down.
