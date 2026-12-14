export const workshop = {
  title: "Build an AI agent that survives production",
  price: 2000,
  length: "Two hours",
  /** Slot rules. Everything here is a setting, not a constant, so the window can change without a deploy. */
  window: {
    daysAhead: 21,
    minNoticeHours: 24,
    timeZone: "Asia/Kolkata",
    /** Weekday slots, local time, 24h clock. Evenings only by default. */
    weekday: { from: 19, to: 21 },
    /** Weekend slots, local time. */
    weekend: { from: 10, to: 21 },
  },
  outcomes: [
    {
      title: "A tool layer you can trust",
      body: "Typed inputs, a permission check on every write, and a dry run that shows what the agent would have done before it does it.",
    },
    {
      title: "Retries that do not do the work twice",
      body: "Idempotency keys, timeouts, and backoff with a cap, so a flaky API costs you a second of latency instead of a duplicate ticket.",
    },
    {
      title: "A budget and a kill switch",
      body: "Max steps, max rupees per run, structured logs, and one flag that stops the whole thing.",
    },
    {
      title: "Ten evals that catch a regression",
      body: "The small set of cases I run before every change, because the model, the prompt and the tools all drift.",
    },
  ],
  agenda: [
    {
      time: "0:00",
      title: "Your agent, on the table",
      body: "We start from what you have. If you have nothing yet, we start from the reference agent below and build it together.",
    },
    {
      time: "0:15",
      title: "The tool layer",
      body: "One tool at a time, typed schema, a permission check on the write, and a dry run you can read in the logs.",
    },
    {
      time: "0:45",
      title: "Writing safely",
      body: "Approvals where the agent touches something real, idempotency keys, retries with backoff, and timeouts that end a stuck run.",
    },
    {
      time: "1:15",
      title: "Budgets, logs and the kill switch",
      body: "A cost cap per run, a step limit, structured logs, and the flag that turns it off without a deploy.",
    },
    {
      time: "1:35",
      title: "Evals",
      body: "Ten cases from your own failures, a script that runs them, and what to do when one flips.",
    },
    {
      time: "1:50",
      title: "Your next week",
      body: "What to ship first, what to leave alone, and the questions to ask after the first real user. The last ten minutes are yours.",
    },
  ],
  goodFit: [
    "You have an agent that works in a demo and not in production.",
    "You are comfortable in Node or Python and know what an HTTP request is.",
    "You want your own code reviewed, not a course.",
  ],
  notFit: [
    "You have never written code. Two hours is too short to start there.",
    "You want a tour of prompt tricks. This is about the system around the model.",
    "You need a certificate. I do not have one to give.",
  ],
  bring: [
    "Your laptop, with the code you want to work on if you have it.",
    "Node 20 or newer, or Python 3.11 and up. The patterns port either way.",
    "An API key from any model provider, so we can run things live.",
  ],
  faqs: [
    {
      q: "What does it cost?",
      a: "₹2,000 for two hours, one person. You pay when you book the slot, and the money is the only thing that holds it.",
    },
    {
      q: "How do I pick a time?",
      a: "Pick any slot on this page. Those are real openings in my calendar, evenings and weekends, and the slot is taken the moment you book it.",
    },
    {
      q: "Do I need to know a framework?",
      a: "No. Plain Node or Python and the provider's own SDK. No agent framework, nothing to install beyond that.",
    },
    {
      q: "Can I drop out?",
      a: "Any time before you pay, yes, just tell me. After you have paid, tell me at least a day before and I will refund you or move you to the next session.",
    },
    {
      q: "What if I get stuck before the session?",
      a: "Message me. Setup is the boring part and I would rather fix it before we start than spend your two hours on it.",
    },
  ],
} as const;
