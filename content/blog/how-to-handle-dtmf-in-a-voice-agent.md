---
title: "How to handle DTMF in a voice agent"
description: "Press 1 for sales still runs most phone trees. Where the digits arrive, why speech recognition should not see them, and how to send tones into an IVR without guessing."
date: "2026-12-30"
id: 61
tags: ["Realtime voice", "AI agents", "Product engineering"]
---

Every voice agent eventually meets a phone tree. "Press 1 for sales, press 2 for support." The agent hears the menu, understands it perfectly, and then has to do something that is not speaking: send a tone.

DTMF, the beeps behind a keypad, is the oldest interface in telephony and the one most voice stacks handle worst, because it is not audio to be understood, it is signalling to be read.

## Where the digits actually arrive

There are two paths, and knowing which one you have decides the whole implementation.

**Out of band.** Most carriers and telephony providers send keypresses as separate events, not as audio: RFC 4733 telephone-event packets on the RTP stream, or a webhook event from the provider. Twilio, for example, gives you a `dtmf` event with the digit, and the audio stream contains nothing useful.

**In band.** The tone is mixed into the audio. This happens with some SIP trunks and with anything that records a call and replays it. If the digits only exist as sound, you have to detect them from the samples.

Check which one you are getting before writing any code. If your provider sends events, the entire problem becomes "handle an event", and any tone detection you write is dead code.

## Do not send DTMF to the speech recogniser

If the tones are in band and you pass the audio to transcription, one of two things happens. The recogniser ignores the tone and you lose the keypress, or it transcribes it as a number that the model then treats as something the person said.

Either way, the model gets a fact it did not earn. A "1" that came from a keypad is not the same as a person saying "one", and mixing them corrupts the transcript in a way that is very hard to debug later.

Strip the tone before transcription, or gate transcription while tones are present, and hand the digit to the state machine as its own kind of input.

## Give the model the digit as a tool, not as text

The clean design treats a keypress as an event with the same standing as a spoken turn:

```ts
onDtmf((digit) => {
  state.lastInput = { kind: "dtmf", digit, at: Date.now() };
  if (state.awaiting === "menu-choice") {
    routeMenuChoice(digit);
  } else {
    // not expected here: tell the user, do not guess
    speak("Sorry, I didn't catch which option you wanted.");
  }
});
```

Two rules make this behave. First, a digit is only meaningful in a state that expects one; an unexpected digit is a prompt to repeat the options, not a reason to invent a choice. Second, a digit and a spoken answer should reach the same routing function, so the rest of the flow does not care how the answer arrived.

That second rule matters more than it sounds. Phone menus often say "press 1 or say sales", and users do both, sometimes in the same breath. If the two paths converge immediately, the flow handles it. If they converge three steps later, you get two branches to maintain and one of them will be wrong.

## Sending tones into a phone tree

When the agent is the caller, it has to navigate someone else's IVR. Three things go wrong.

**Sending too early.** The tone arrives before the menu finishes and the IVR ignores it, or worse, treats it as an invalid choice and hangs up. Wait for the prompt to finish, or for a silence of a few hundred milliseconds, then send.

**Sending too fast.** Digits sent back to back are sometimes collapsed by the receiving system. Put 100 to 200ms between them, and use the provider's own DTMF API rather than generating tones into the audio stream if one exists.

**Sending the wrong thing.** IVRs count differently: some accept "1" for the first option, some want "01". Read the menu, and when it is ambiguous, prefer the spoken path if the IVR supports it.

A practical pattern is to have the model produce a plan rather than a tone: "the menu offers sales as option 1, I will press 1 after the prompt ends". Then the deterministic layer executes it with the timing rules. The model is good at understanding the menu and bad at real-time signalling, which is the same split as everywhere else in a voice agent.

## The two things not to build

**Card numbers by keypad.** If a flow asks a caller to type a card number, do not handle those digits yourself. They land in logs, transcripts and state, and the compliance cost is not worth it. Use the payment provider's hosted IVR capture or send a link instead.

**A tone detector for audio that already has events.** It is a common way to spend a week: writing a Goertzel filter for a provider that was already sending telephone-event packets the whole time.

## Test with a recorded menu

Record a real phone tree, ten seconds of "press 1 for sales", and replay it through the pipeline. Assert three things: the menu was transcribed correctly, the digit the agent chose matches the option it wanted, and the tone was sent after the prompt ended rather than during it.

Then test the other direction: send a keypress into your own agent and assert that it routes without producing a transcription. Both directions are cheap once you have the fixture, and both are broken by default in most implementations.

## What I would tell someone starting today

1. **Find out whether digits arrive as events or audio.** Everything else follows from that.
2. **Keep tones out of the transcript.** A keypress is an event, not a word.
3. **Route digits and speech through the same function.** Menus accept both and users mix them.
4. **Send tones after the prompt, with gaps.** Early and fast are both failures.
5. **Never take card digits yourself.** Use the provider's capture or a link.

Phone menus are twenty years old and still the most reliable way to reach a human at a large company. A voice agent that can press 1 is more useful than one that can only talk, and the difference is a few lines of state machine.
