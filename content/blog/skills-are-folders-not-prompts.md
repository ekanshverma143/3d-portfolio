---
title: "Skills are folders, not prompts"
description: "My agent manual grew to 400 lines and every turn paid for all of it. Splitting it into skills that load only when they match, what makes a skill fire, and how to test the routing."
date: "2026-12-10"
id: 41
tags: ["AI agents", "Developer tools", "LLMs"]
---

My CLAUDE.md started at about 30 lines and grew to just over 400. Every line was true, and every line was paid for on every turn, including the 80% of turns that had nothing to do with Razorpay webhooks or the PDF renderer.

The file also got worse as it got longer. Rules from different parts of the codebase started to contradict each other, and when they did, the model picked one at random. A 400 line manual has no way to say "this part does not apply right now".

So I split it. What replaced it is the pattern most agent tools have settled on: instructions live in small folders next to the work they describe, and the agent reads only the folder that matches the task. Claude Code calls them skills. Databricks shipped the same idea in its Genie Code CLI today, where the agent loads Databricks-authored skills for the resource it is touching. The Slack agents use a rules file per team. The names differ, the mechanics are the same.

## What a skill actually is

A folder with a `SKILL.md` in it. The file has a small header and a body:

```md
---
name: razorpay-plans
description: Change pricing, plans or premium entitlements in the billing service.
  Use when a task touches subscriptions, coupons, plan upgrades, trial lengths
  or Razorpay webhooks.
---

# Razorpay plans

- Prices live in `src/billing/plans.ts`. Never hardcode an amount in a handler.
- A coupon without an expiry is a bug, not a default.
```

Anything else in the folder (scripts, reference docs, fixtures) sits next to it and gets read only if the body points at it.

What matters is what happens at startup. The agent loads the name and description of every skill and nothing else. When a task arrives it decides which skills to open, then reads the bodies of those. A body can point at further files, which are read only if the task needs them. Three levels: the menu, the instructions, the appendix.

## The description is the whole API

The body is easy to get right. The description is where skills fail, because it is the only thing the agent sees before deciding.

Two ways to get it wrong.

**Too vague.** "Helps with billing" tells the router nothing. A request like "add a coupon for the annual plan" never loads it, and the agent edits prices by hand instead.

**Too greedy.** "Use for anything related to payments, billing, money, invoices, refunds, pricing or checkout" fires on every task that mentions an amount, and you are back to a 400 line manual, just loaded by a worse router.

What works is a description with two halves: what the skill covers, and the words a person would actually use when they need it. The second half is doing most of the work. I write it from real requests. I keep the last 50 things people asked the agent, and I check that the trigger words cover the ones this skill should catch.

## The math that makes this worth doing

Forty skills at roughly 50 tokens of description each is about 2,000 tokens always resident. The manual they replaced was around 12,000 tokens, loaded on every turn whether or not it applied. On a small task that is the difference between a 14k prompt and a 4k prompt, and it shows up in the bill and in the latency.

The saving is not the point though. The point is that instructions now have a scope. A skill about the PDF renderer cannot contradict a skill about webhooks, because they are never in context for the same question. The 400 line file had no such guarantee.

## Put deterministic steps in a script, not in prose

The most useful thing in a skill folder is usually not the markdown.

Anything the agent does the same way every time should be a script in the folder, with the skill saying when to run it and what to pass. Comparing plan tables, generating a migration, checking that every price has a test. Prose instructions for those steps cost you on every use, because the model re-derives the procedure and occasionally derives it differently.

```md
## Checking a price change

Run `scripts/check-plans.ts` after any edit to `plans.ts`. It fails if a plan is
missing a price, if a coupon has no expiry, or if an amount has no matching test.
```

One line, always the same behaviour, and the agent gets a real error message instead of a rule it might follow.

## Facts do not belong in a skill either

A skill is instructions, not a database. The moment it says "the enterprise plan costs 4,999 per month", you have a second copy of a fact that lives in code, and it will be wrong in six weeks with nobody noticing. I wrote about that in [Facts in code, not in the model](/blog/facts-in-code-not-in-the-model). Same rule here: a skill should tell the agent where to read the price, not what the price is.

The exception is a fact the agent cannot read anywhere, like a policy decision that exists only in someone's head. Those go in the skill with a date and a link to the decision.

## Test the routing, not just the answer

When a skill is wrong, the symptom is almost never a bad answer. It is a skill that never loaded, or two that both loaded.

So the test suite is a list of requests, not a list of outputs. Twenty real ones, each with the skills it should load. Half should fire and half should not, and the ones that should not are the interesting half.

I run that list after any change to a description. It takes a minute, and it catches the failure unit tests never see: a skill that quietly stopped matching because someone reworded its header.

The other half is logging. Every turn should record which skills were loaded. When an answer looks wrong, the first question is whether the agent had the instructions at all.

## What I would tell someone starting today

1. **Start from the manual you already have.** Split it where the rules stop applying. If two paragraphs never matter for the same task, they are two skills.
2. **Write descriptions from real requests, not from the code.** The code tells you what the area is. Your last 50 prompts tell you what people say when they need it.
3. **Keep the body short and push detail one level down.** A skill that is 300 lines has become the manual again.
4. **Move anything deterministic into a script.** If the agent would do it the same way every time, it should not be deciding.
5. **Delete skills that never fire.** A skill with no routing history is a tax with no return.

None of this is about one vendor's format. It is the same problem as any other router. Give the system a small menu, make the menu entries honest, and make sure what is behind each entry is worth opening.
