export const workshop = {
  title: "Build an AI agent that survives production",
  price: 250,
  seats: 20,
  length: "Two hours",
  /** Set once the slot is fixed, for example "Sunday 20 December, 8:00 PM IST". */
  when: "",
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
      title: "The agent that demos and the agent that ships",
      body: "What actually breaks in production: tool errors, loops with no exit, a write that ran twice, a bill nobody expected.",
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
      title: "Shipping checklist",
      body: "What to check before the first real user, and the questions to ask after the first week. Open floor after that.",
    },
  ],
  goodFit: [
    "You have built a demo agent and now it has to run unattended.",
    "You are comfortable in Node or Python and know what an HTTP request is.",
    "You want the code, the failure modes and the checklist, not slides.",
  ],
  notFit: [
    "You have never written code. Two hours is too short to start there.",
    "You want a tour of prompt tricks. This session is about the system around the model.",
    "You need a certificate. I do not have one to give.",
  ],
  bring: [
    "A laptop with Node 20 or newer (Python works too, the patterns port).",
    "An API key from any model provider. The session costs a few rupees in tokens, no more.",
    "A GitHub account, so you can push what you build and keep it.",
  ],
  faqs: [
    {
      q: "What does it cost?",
      a: "₹250 for the two hours, and nothing today. You register free now. When twenty people are in, I message everyone with the date and the fee, and you pay only if you still want the seat.",
    },
    {
      q: "Do I need to know a framework?",
      a: "No. Plain Node and the provider's own SDK. No agent framework, nothing to install beyond that.",
    },
    {
      q: "What if more than twenty register?",
      a: "The next twenty go on a waitlist for a second session. Register anyway, the first people on the list get the seats.",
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
