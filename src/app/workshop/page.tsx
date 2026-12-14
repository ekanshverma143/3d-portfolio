import type { Metadata } from "next";
import { Container } from "@/components/ui";
import {
  EvalsArtifact,
  RepoArtifact,
  RunArtifact,
  TicketArtifact,
} from "@/components/workshop/artifacts";
import { SignupForm } from "@/components/workshop/signup-form";
import { site } from "@/content/site";
import { workshop } from "@/content/workshop";
import { loadSignups } from "@/lib/workshop/store";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Workshop: build an AI agent that survives production",
  description:
    "A two hour live workshop where you build one AI agent end to end: the tool layer, approvals, retries, a budget cap and the evals that let it run unattended. Twenty seats, 250 rupees once they fill.",
  alternates: { canonical: "/workshop" },
};

const ink = "text-[#16150f]";
const body = "text-[#4a473f]";
const faint = "text-[#8a8578]";
const rule = "border-[#ddd6c6]";
const label = `font-mono text-[11px] uppercase tracking-[0.16em] ${faint}`;

const steps = [
  {
    t: "Register free",
    b: "Your name, an email and a WhatsApp number if you want one. Nothing to pay today.",
  },
  {
    t: "At twenty, I message you",
    b: `When the ${workshop.seats} seats are in, everyone gets the date and the fee. If the date does not work, you drop out with nothing lost.`,
  },
  {
    t: "Pay to hold the seat",
    b: `₹${workshop.price} on Razorpay, then the joining link and the starter repo. That is the only payment step.`,
  },
];

export default async function WorkshopPage() {
  const { signups } = await loadSignups();
  const taken = Math.min(signups.length, workshop.seats);
  const full = taken >= workshop.seats;
  const left = Math.max(workshop.seats - taken, 0);
  const pct = Math.round((taken / workshop.seats) * 100);

  return (
    <div className="min-h-dvh bg-[#f7f4ec] text-[#16150f]">
      <section className="pt-28 pb-14 sm:pt-36 sm:pb-16">
        <Container>
          <p className={label}>Workshop · two hours · live</p>
          <h1 className="mt-6 max-w-4xl text-[2.6rem] leading-[0.98] font-medium tracking-[-0.045em] text-balance sm:text-[4.25rem]">
            Build an AI agent that survives production
          </h1>
          <p className={`mt-6 max-w-xl text-lg leading-relaxed ${body}`}>
            Two hours. You leave with a working agent, the repo it lives in, and the evidence that it behaves.
          </p>

          <div className="mt-9 flex max-w-3xl flex-col gap-6 rounded-2xl border border-[#ddd6c6] bg-white p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div>
              <p className={label}>Seats</p>
              <p className="mt-2 flex items-baseline gap-2">
                <span className="text-4xl font-medium tracking-tight tabular-nums">{left}</span>
                <span className={`text-sm ${faint}`}>of {workshop.seats} left</span>
              </p>
              <div className="mt-3 h-1 w-40 overflow-hidden rounded-full bg-[#e8e2d4]">
                <div className="h-full rounded-full bg-[#b8431f] transition-all" style={{ width: `${pct}%` }} />
              </div>
            </div>
            <a
              href="#register"
              className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-full bg-[#16150f] px-6 py-3.5 text-sm font-medium text-[#f7f4ec] transition-colors hover:bg-[#b8431f]"
            >
              {full ? "Join the waitlist" : "Register free"}
              <svg viewBox="0 0 16 16" fill="none" aria-hidden className="size-3.5">
                <path d="M2 8h11M9 4l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </a>
          </div>
          <p className={`mt-3 text-xs ${faint}`}>
            Free to register. ₹{workshop.price} once the {workshop.seats} seats fill, and the date goes out with it.
          </p>
        </Container>
      </section>

      <section className={`border-t ${rule} py-16 sm:py-20`}>
        <Container>
          <p className={label}>What you walk out with</p>
          <h2 className="mt-3 max-w-2xl text-3xl font-medium tracking-[-0.03em] sm:text-4xl">
            Four things you can open the next morning
          </h2>
          <p className={`mt-4 max-w-2xl text-[17px] leading-relaxed ${body}`}>
            Not notes, and not a slide deck you never reopen. This is the output of the two hours.
          </p>
          <div className="mt-10 grid gap-10 sm:grid-cols-2 sm:gap-x-8 sm:gap-y-12">
            <RepoArtifact />
            <RunArtifact />
            <EvalsArtifact />
            <TicketArtifact />
          </div>
        </Container>
      </section>

      <section className={`border-t ${rule} py-16 sm:py-20`}>
        <Container>
          <div className="max-w-4xl">
            <p className={label}>What you build</p>
            <h2 className="mt-3 text-3xl font-medium tracking-[-0.03em] sm:text-4xl">
              One agent, four tools, one of them a write
            </h2>
            <div className={`mt-5 max-w-2xl space-y-4 text-[17px] leading-[1.75] ${body}`}>
              <p>
                It reads a support email, looks up the customer, drafts a reply and files a ticket in the tracker.
                Simple enough to finish in two hours, real enough that every way it can go wrong is a problem you will
                meet at work.
              </p>
              <p>Then we spend the rest of the session making it safe to leave running. That part is the session.</p>
            </div>
            <dl className={`mt-10 grid gap-x-12 gap-y-7 border-t ${rule} pt-9 sm:grid-cols-2`}>
              {workshop.outcomes.map((o) => (
                <div key={o.title}>
                  <dt className="text-sm font-medium">{o.title}</dt>
                  <dd className={`mt-2 text-sm leading-relaxed ${body}`}>{o.body}</dd>
                </div>
              ))}
            </dl>
          </div>
        </Container>
      </section>

      <section className={`border-t ${rule} py-16 sm:py-20`}>
        <Container>
          <div className="max-w-4xl">
            <p className={label}>The two hours</p>
            <h2 className="mt-3 text-3xl font-medium tracking-[-0.03em] sm:text-4xl">How it runs</h2>
            <ol className={`mt-8 divide-y ${rule} border-y ${rule}`}>
              {workshop.agenda.map((a) => (
                <li key={a.time} className="grid gap-2 py-5 sm:grid-cols-[4rem_1fr] sm:gap-6">
                  <span className={`font-mono text-xs ${faint} sm:pt-1.5`}>{a.time}</span>
                  <div>
                    <p className="font-medium">{a.title}</p>
                    <p className={`mt-1.5 text-sm leading-relaxed ${body}`}>{a.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </Container>
      </section>

      <section className={`border-t ${rule} py-16 sm:py-20`}>
        <Container>
          <div className="max-w-4xl">
            <p className={label}>Fit</p>
            <h2 className="mt-3 text-3xl font-medium tracking-[-0.03em] sm:text-4xl">Who this is for</h2>
            <div className="mt-8 grid gap-10 sm:grid-cols-2">
              <div>
                <p className={label}>Good fit</p>
                <ul className={`mt-4 space-y-3 border-t ${rule} pt-4 text-sm leading-relaxed ${body}`}>
                  {workshop.goodFit.map((g) => (
                    <li key={g} className="flex gap-3">
                      <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-[#b8431f]" />
                      <span>{g}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className={label}>Not a fit</p>
                <ul className={`mt-4 space-y-3 border-t ${rule} pt-4 text-sm leading-relaxed ${body}`}>
                  {workshop.notFit.map((g) => (
                    <li key={g} className="flex gap-3">
                      <span aria-hidden className="mt-3 h-px w-3 shrink-0 bg-[#c9c2b1]" />
                      <span>{g}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </Container>
      </section>

      <section className={`border-t ${rule} py-16 sm:py-20`}>
        <Container>
          <div className="max-w-4xl">
            <p className={label}>Before we start</p>
            <h2 className="mt-3 text-3xl font-medium tracking-[-0.03em] sm:text-4xl">What to bring</h2>
            <ul className={`mt-8 max-w-2xl space-y-3 border-t ${rule} pt-6 text-[17px] leading-relaxed ${body}`}>
              {workshop.bring.map((b) => (
                <li key={b} className="flex gap-3">
                  <span aria-hidden className="mt-3 h-px w-4 shrink-0 bg-[#c9c2b1]" />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          </div>
        </Container>
      </section>

      <section className={`border-t ${rule} py-16 sm:py-20`}>
        <Container>
          <div className="max-w-4xl">
            <p className={label}>Paying</p>
            <h2 className="mt-3 text-3xl font-medium tracking-[-0.03em] sm:text-4xl">How it works</h2>
            <ol className={`mt-8 divide-y ${rule} border-y ${rule}`}>
              {steps.map((s, i) => (
                <li key={s.t} className="grid gap-2 py-5 sm:grid-cols-[4rem_1fr] sm:gap-6">
                  <span className={`font-mono text-xs ${faint} sm:pt-1.5`}>0{i + 1}</span>
                  <div>
                    <p className="font-medium">{s.t}</p>
                    <p className={`mt-1.5 text-sm leading-relaxed ${body}`}>{s.b}</p>
                  </div>
                </li>
              ))}
            </ol>
            <p className={`mt-6 max-w-2xl text-sm leading-relaxed ${body}`}>
              I priced the first one at ₹{workshop.price} on purpose. I would rather have twenty people building in the
              room than five people paying. If it works, the next one costs more.
            </p>
          </div>
        </Container>
      </section>

      <section className={`border-t ${rule} py-16 sm:py-20`}>
        <Container>
          <div className="max-w-4xl">
            <p className={label}>Questions</p>
            <h2 className="mt-3 text-3xl font-medium tracking-[-0.03em] sm:text-4xl">Before you register</h2>
            <dl className={`mt-8 max-w-3xl divide-y ${rule} border-y ${rule}`}>
              {workshop.faqs.map((f) => (
                <div key={f.q} className="py-5">
                  <dt className="font-medium">{f.q}</dt>
                  <dd className={`mt-2 text-sm leading-relaxed ${body}`}>{f.a}</dd>
                </div>
              ))}
            </dl>
          </div>
        </Container>
      </section>

      <section id="register" className={`scroll-mt-20 border-t ${rule} py-16 sm:py-20`}>
        <Container>
          <div className="max-w-3xl">
            <p className={label}>Register</p>
            <h2 className="mt-3 text-3xl font-medium tracking-[-0.03em] sm:text-4xl">
              {full ? "The twenty are in. Join the waitlist" : "Take one of the twenty"}
            </h2>
            <p className={`mt-3 max-w-2xl text-sm leading-relaxed ${body}`}>
              {full
                ? "The first session is full. Register and you get the next one before it goes out anywhere else."
                : "Free to register, and it holds your place. I only ask for the fee once the seats are filled and the date is set."}
            </p>
            <div className="mt-8">
              <SignupForm seats={workshop.seats} taken={taken} />
            </div>
            <p className={`mt-6 text-sm ${body}`}>
              Anything else, email{" "}
              <a href={`mailto:${site.email}?subject=Workshop`} className="text-[#16150f] underline decoration-[#b8431f] underline-offset-3">
                {site.email}
              </a>
              .
            </p>
          </div>
        </Container>
      </section>
    </div>
  );
}
