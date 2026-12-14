import type { ReactNode } from "react";

const frame = "flex flex-col overflow-hidden rounded-xl bg-[#111110] text-[#e9e7e2] sm:min-h-[19rem]";
const bar = "flex items-center justify-between border-b border-white/10 px-4 py-2.5 font-mono text-[11px]";
const foot = "mt-auto flex flex-wrap gap-x-4 gap-y-1 border-t border-white/10 px-4 py-2.5 font-mono text-[10.5px] text-[#8d8a83]";

function Artifact({ children, title, note }: { children: ReactNode; title: string; note: string }) {
  return (
    <figure className="min-w-0">
      <div className={frame}>{children}</div>
      <figcaption className="mt-3">
        <p className="text-sm font-medium text-[#16150f]">{title}</p>
        <p className="mt-1 text-sm leading-relaxed text-[#6b675d]">{note}</p>
      </figcaption>
    </figure>
  );
}

const files = [
  ["README.md", "42"],
  ["src/agent.ts", "118"],
  ["src/tools/read-email.ts", "64"],
  ["src/tools/find-customer.ts", "58"],
  ["src/tools/draft-reply.ts", "71"],
  ["src/tools/file-ticket.ts", "83"],
  ["src/guard/approvals.ts", "46"],
  ["src/guard/budget.ts", "38"],
  ["evals/cases.yaml", "120"],
];

export function RepoArtifact() {
  return (
    <Artifact
      title="The repo"
      note="One agent, four tools, the guards around them, and the eval set. Forked to your account before you leave."
    >
      <div className={bar}>
        <span className="text-[#e9e7e2]">workshop-agent</span>
        <span className="text-[#8d8a83]">main · 12 files</span>
      </div>
      <ul className="px-4 py-3 font-mono text-[11.5px] leading-[1.9]">
        {files.map(([name, lines]) => (
          <li key={name} className="flex items-baseline justify-between gap-4">
            <span className="truncate text-[#d8d5ce]">{name}</span>
            <span className="shrink-0 text-[#6f6c66]">{lines} lines</span>
          </li>
        ))}
      </ul>
      <div className={foot}>
        <span>node 20</span>
        <span>no agent framework</span>
        <span>tests included</span>
      </div>
    </Artifact>
  );
}

const run: { step: string; status: string; guard?: boolean }[] = [
  { step: "read_email", status: "ok 40ms" },
  { step: "find_customer", status: "ok 120ms" },
  { step: "plan", status: "ok 1.9s" },
  { step: "draft_reply", status: "ok 2.4s" },
  { step: "request_approval", status: "approved 12s", guard: true },
  { step: "file_ticket", status: "1 ticket", guard: true },
  { step: "run_evals", status: "10 pass", guard: true },
];

export function RunArtifact() {
  return (
    <Artifact
      title="The agent, running"
      note="Every step logged. One approval before the write, one retry that cannot file the same ticket twice."
    >
      <div className={bar}>
        <span className="text-[#e9e7e2]">run 8f2c1a · support triage</span>
        <span className="text-[#8d8a83]">38s</span>
      </div>
      <ol className="px-4 py-3 font-mono text-[11.5px] leading-[1.9]">
        {run.map((r, i) => (
          <li key={r.step} className="flex items-baseline gap-3">
            <span className="w-3 shrink-0 text-[#5f5c57]">{i + 1}</span>
            <span className="min-w-0 flex-1 truncate text-[#d8d5ce]">{r.step}</span>
            <span className={r.guard ? "shrink-0 text-[#ffb35c]" : "shrink-0 text-[#8d8a83]"}>{r.status}</span>
          </li>
        ))}
      </ol>
      <div className={foot}>
        <span>budget 1.80 / 25.00</span>
        <span>steps 7 / 12</span>
        <span>kill switch armed</span>
      </div>
    </Artifact>
  );
}

const cases = [
  ["refund request, no order id", "412ms"],
  ["duplicate ticket, retried write", "380ms"],
  ["angry customer, escalation path", "501ms"],
  ["customer not in the system", "288ms"],
  ["tool timeout, second attempt", "1044ms"],
];

export function EvalsArtifact() {
  return (
    <Artifact
      title="The eval output"
      note="Ten cases taken from real failures. Run before every change, so a regression shows up on your laptop and not in a customer's inbox."
    >
      <div className={bar}>
        <span className="text-[#e9e7e2]">pnpm evals</span>
        <span className="text-[#8d8a83]">10 cases</span>
      </div>
      <ul className="px-4 py-3 font-mono text-[11.5px] leading-[1.9]">
        {cases.map(([name, ms]) => (
          <li key={name} className="flex items-baseline gap-3">
            <span className="shrink-0 text-[#7fd1a3]">PASS</span>
            <span className="min-w-0 flex-1 truncate text-[#d8d5ce]">{name}</span>
            <span className="shrink-0 text-[#6f6c66]">{ms}</span>
          </li>
        ))}
      </ul>
      <div className={foot}>
        <span className="text-[#7fd1a3]">10 passed</span>
        <span>0 failed</span>
        <span>4.2s</span>
      </div>
    </Artifact>
  );
}

const ticket = [
  ["customer", "Sneha R · sneha@example.com"],
  ["subject", "Order arrived damaged"],
  ["priority", "normal"],
  ["approved by", "ekansh, 12s"],
];

export function TicketArtifact() {
  return (
    <Artifact
      title="The ticket it filed"
      note="The write at the end of the run. It waits for a human until the evals say it has earned the right to skip that."
    >
      <div className={bar}>
        <span className="text-[#e9e7e2]">TICKET-4821</span>
        <span className="text-[#ffb35c]">open</span>
      </div>
      <dl className="px-4 py-3 font-mono text-[11.5px] leading-[1.9]">
        {ticket.map(([k, v]) => (
          <div key={k} className="flex gap-3">
            <dt className="w-24 shrink-0 text-[#6f6c66]">{k}</dt>
            <dd className="min-w-0 truncate text-[#d8d5ce]">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="border-t border-white/10 px-4 py-3 font-mono text-[11px] leading-relaxed text-[#8d8a83]">
        <p className="text-[#d8d5ce]">Draft reply</p>
        <p className="mt-1">
          Hi Sneha, sorry the order arrived damaged. I have raised a replacement and a pickup for the broken unit. You
          will get the tracking by tomorrow evening.
        </p>
      </div>
      <div className={foot}>
        <span>filed by agent</span>
        <span>1 write</span>
        <span>key 8f2c-01</span>
      </div>
    </Artifact>
  );
}
