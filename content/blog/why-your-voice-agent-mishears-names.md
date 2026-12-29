---
title: "Why your voice agent mishears names"
description: "A wrong email loses the booking, and names are where speech recognition is weakest. Reading back, spelling, digit grouping, and knowing which fields need confirmation."
date: "2026-12-29"
id: 60
tags: ["Realtime voice", "AI agents", "Product engineering"]
---

Overall transcription accuracy of 95% sounds acceptable until you work out where the errors land. They land on names, email addresses, postcodes and booking references, which is to say the payload of the call. A sentence with one wrong word is still understood. An email with one wrong letter is a customer who never hears from you.

Voice agents are usually built around a general accuracy number, and that number hides the only failures that matter.

## Why names are the hard part

Four things stack up.

**Out of vocabulary.** Speech models are trained on common words. A surname from a language the training data under-represents is guessed from the nearest common name, and the guess is confident.

**Homophones.** Bryan and Brian, Sara and Sarah, Lee and Leigh, Jay and Jai. Audio cannot distinguish them, so no model can. The correct answer is not in the acoustics.

**Narrowband telephony.** An 8kHz phone line removes most of the energy above 4kHz, which is exactly where the difference between "s" and "f" lives. On a phone call, "Smyth" and "Fmyth" are the same sound.

**The model's prior.** A model that has seen "Smith" ten thousand times and "Smythe" twice will prefer the common one unless the audio is unusually clear.

None of this is fixed by a bigger model. It is fixed by treating identifiers as a different kind of data from conversation.

## Read back, but only what matters

Confirmation is the cheapest fix and the easiest to overuse. Reading back every field turns a thirty-second call into a two-minute interrogation, and people start saying "yes" to everything, which is worse than no confirmation at all.

So decide which fields are load-bearing before you write the prompt. A booking needs a date, a time and one contact method. The name is nice to have. The email is essential and the least reliable, so it gets the confirmation and the name does not.

Then read back in a way that makes the error audible:

- **Email:** say it in parts. "That's s-a-m dot s-h-a-r-m-a at gmail dot com. Have I got that right?" Reading a whole address as a stream is a blur; splitting the local part, the domain and the top level lets the person catch the one wrong letter.
- **Digits:** group them. Phone numbers and booking references read in groups of three or four with a small pause are far more catchable than a continuous stream. "Four four seven, two one nine, zero eight."
- **Dates:** say the day and the weekday. "Tuesday the 30th" gives the person two chances to notice a mistake, because the weekday is checkable independently.

## Spelling is a tool with a cost

Asking someone to spell a name is accurate and slow, and it fails on the letters that sound alike: B, C, D, E, G, P, T, V, Z. In a noisy call, "bee" and "dee" are a coin flip.

The phonetic alphabet fixes the ambiguity, and it has its own problem: most people do not know it. Asking a customer to use NATO codes makes them feel tested.

A middle path that works well in practice: spell the letters back as words the agent chooses. "So that's S for Sierra, H for Hotel, A for Alpha. Is that right?" The person only has to recognise their letter, not produce a code word, and the audio difference between "Sierra" and "Foxtrot" survives a bad line.

Use spelling for short fields with high stakes: a surname on a booking, a reference code. Do not use it for a long email address.

## Move the unreliable field to another channel

The most reliable way to collect an email address on a phone call is not to collect it on the phone call.

If the flow allows it, say "I'll send you a text with a link, put your email in there and it comes straight back to me". A form has no accents, no bandwidth limits, no homophones, and the person can check what they typed before submitting.

The same applies to anything long or structured: a full address, a policy number, a list of items. The voice call is good at intent and bad at data entry, and a good agent knows which one it is doing.

## Use a candidate list when you have one

If the person is calling about an existing booking, you do not need to transcribe their name from scratch. Ask for the reference, look it up, and confirm: "I have a booking for Tuesday at four under S. Sharma. Is that the right one?"

Confirmation against a known set is much easier than transcription. The person is checking a claim rather than producing a value, and the error rate collapses. Whenever the data already exists somewhere, prefer lookup and confirm over listen and transcribe.

## Measure by field, not by sentence

A single word error rate hides everything. Track accuracy per field type: names, emails, phone numbers, dates, references. They have different failure rates and different fixes, and the email number is the one that predicts lost customers.

Then keep the audio for failed fields. Thirty seconds of audio around a confirmed mistake is the most useful training data you will ever collect, whether you use it to tune a vocabulary, add a prompt hint, or decide that field should move to a form.

## What I would tell someone starting today

1. **Rank fields by cost of an error.** Confirm the ones that lose money, not the ones that are easy to confirm.
2. **Read back in parts.** Email in three chunks, digits in groups, dates with the weekday.
3. **Use spelling sparingly, and choose the code words yourself.** Sierra and Foxtrot survive a bad line; B and D do not.
4. **Move long fields to a link.** The phone is for intent, a form is for data entry.
5. **Look up and confirm when you can.** Checking a claim beats transcribing a value.

Speech recognition is good enough for conversation and not good enough for data entry, and the difference is not a model problem. It is a design decision about which parts of the call need a different channel.
