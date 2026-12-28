---
title: "What to do when the caller goes silent"
description: "Dead air in a voice agent is three different problems: a thinking pause, a distracted person, or a voicemail. Each needs a different number of seconds and a different response."
date: "2026-12-28"
id: 59
tags: ["Realtime voice", "AI agents", "Product engineering"]
---

The agent asks a question, and nothing comes back. Two seconds pass, five, ten. Then one of three things happens: the agent re-asks the same question in the same words, it hangs up, or it starts talking to fill the silence and talks for a minute to a voicemail.

Silence is the most common state in a phone call and the least designed part of a voice agent. It is also three different situations that look identical from the microphone.

## Three silences, three responses

**A thinking pause.** Someone is deciding, or reading a document, or checking a date. It lasts under about two seconds and the correct response is to wait. Talking over it is the single most irritating thing an agent can do, and it teaches the user to answer faster and worse.

**A distracted person.** They put the phone down, or someone walked in. This lasts from five seconds to a minute, and the correct response is a nudge, then a clearer one, then a graceful exit.

**A machine.** Voicemail, an IVR, a hold queue, or a phone that answered in someone's pocket. This is not silence at all: there is audio, just not a person. The correct response is to recognise it and get out.

The design question is not "how long do we wait". It is "which of these is it, and how do we find out cheaply".

## Do not fill the first pause

Endpointing already gives you the first number. A trailing-silence window of about 500ms ends the turn, and then the model takes a few hundred milliseconds to respond, so the agent is talking again inside a second of the user stopping.

That is the pause you should not fill. The one that needs a policy is the silence after the agent has asked a question and the user has said nothing at all.

For that, a short wait is the right first move. Three seconds of nothing after a direct question is normal for a person thinking or looking something up. Responding at one second is what makes an agent feel pushy.

## Escalate with words, not repetition

When the wait does expire, the first nudge should add information rather than repeat the question. Repeating it verbatim tells the user the agent did not hear them, which is the wrong message if they are simply thinking.

A sequence that works:

- **3 seconds:** a short prompt that makes it easier to answer. "Take your time. I just need the date you would like."
- **8 seconds:** restate the question with the options, because the silence may mean the question was unclear. "If it helps, I can do Tuesday or Thursday afternoon."
- **15 seconds:** offer a way out. "If now is not a good time, I can send you a link to pick a slot yourself."
- **20 seconds:** close politely and end the call. Do not leave an open line.

Each step should be a different sentence. An agent that says "Are you still there?" three times sounds broken, and it also gives the user nothing to respond to.

## Voicemail is not silence

Voicemail and IVR systems answer instantly and talk for thirty seconds. If your agent starts its greeting on top of a voicemail greeting, you get two voices, a confused transcript, and a recording of your agent talking to a machine that will be reviewed by a person you wanted to impress.

Detect it before the first turn where you can. Signals that help:

- Audio present immediately after the call connects, before the user has said anything.
- Long continuous speech with no pauses for breath in the expected places.
- A transcript that matches the shape of a greeting rather than an answer.
- No response to your first prompt, with background audio continuing.

A simple and effective policy: if there is speech within 300ms of answering and it runs longer than eight seconds without a gap, treat it as a machine, say nothing, and hang up. Silence is better than a monologue left on someone's voicemail.

## Distinguish silence from a dropped line

A quiet user and a dead connection look the same in the transcript and different in the audio. If the stream stops delivering frames, that is a transport event, not a pause, and the response is a reconnect or an end, not a nudge.

Track the two separately: `silenceMs` for "no speech detected" and `noAudioMs` for "no frames arriving". Conflating them produces agents that ask "are you still there?" down a dead line.

## Log the timeline

The useful artifact is a per-turn timeline: user stopped speaking at t0, agent started at t1, silence detected at t2, nudge at t3, call ended at t4. With that, the numbers fall out: average wait before a nudge, share of calls with a nudge, share that recover after one, and where calls die.

Most silence problems are visible as a distribution rather than a single bad call. If 30% of calls get a nudge, the question was probably unclear, and the fix is in the prompt, not the timer.

## What I would tell someone starting today

1. **Wait three seconds after a question before nudging.** Thinking is not an error.
2. **Nudge with information, not repetition.** Add the options, or make the question simpler.
3. **Have an exit.** A fourth nudge is worse than a polite close.
4. **Detect machines early and hang up.** Silence beats a voicemail monologue.
5. **Separate silence from a dropped line.** They need different responses and they look identical in text.

Dead air is where voice products feel least human, because a person on the other end would know the difference between thinking and gone. The agent can learn it too, with two timers and a policy written down.
