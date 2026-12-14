"use client";

import { useState } from "react";

const inputClass =
  "mt-2 h-12 w-full rounded-xl border border-[#ddd6c6] bg-[#fdfcf9] px-4 text-base text-[#16150f] outline-none transition-colors placeholder:text-[#a9a294] focus:border-[#b8431f]";

export function SignupForm({ seats, taken }: { seats: number; taken: number }) {
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [position, setPosition] = useState<number | null>(null);
  const [waitlist, setWaitlist] = useState(false);
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");

  const full = taken >= seats;

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setError("");
    setState("sending");
    try {
      const res = await fetch("/api/workshop/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.get("name"),
          email: form.get("email"),
          whatsapp: form.get("whatsapp"),
          stack: form.get("stack"),
        }),
      });
      const data = (await res.json()) as { ok?: boolean; position?: number; waitlist?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error || "Could not save that. Email me instead.");
        setState("idle");
        return;
      }
      setPosition(data.position ?? null);
      setWaitlist(Boolean(data.waitlist));
      setState("done");
    } catch {
      setError("Could not save that. Email me instead.");
      setState("idle");
    }
  }

  if (state === "done") {
    return (
      <div className="rounded-2xl border border-[#ddd6c6] bg-white p-6 sm:p-8">
        <p className="font-mono text-[11px] tracking-[0.16em] text-[#8a8578] uppercase">
          {waitlist ? "Waitlist" : "Registered"}
        </p>
        <p className="mt-3 text-2xl font-medium tracking-tight text-[#16150f]">
          {waitlist ? `You are on the waitlist, number ${position}.` : `You are in, number ${position} of ${seats}.`}
        </p>
        <p className="mt-3 text-sm leading-relaxed text-[#4a473f]">
          {waitlist
            ? "The first twenty are full, so you get the next session. I will message you before anyone else."
            : `Nothing to pay today. When the twenty seats are in, I message everyone at ${email || "your email"} with the date and the fee.`}
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="rounded-2xl border border-[#ddd6c6] bg-white p-6 sm:p-8">
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="name" className="text-sm text-[#16150f]">
            Name
          </label>
          <input id="name" name="name" required maxLength={80} autoComplete="name" className={inputClass} />
        </div>
        <div>
          <label htmlFor="email" className="text-sm text-[#16150f]">
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            maxLength={120}
            autoComplete="email"
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
          />
        </div>
      </div>
      <div className="mt-5">
        <label htmlFor="whatsapp" className="text-sm text-[#16150f]">
          WhatsApp number <span className="text-[#8a8578]">(optional)</span>
        </label>
        <input
          id="whatsapp"
          name="whatsapp"
          inputMode="tel"
          maxLength={24}
          autoComplete="tel"
          placeholder="+91 98765 43210"
          className={inputClass}
        />
        <p className="mt-2 text-xs text-[#8a8578]">The fastest way to reach you when the seats fill. Used for this session only.</p>
      </div>
      <div className="mt-5">
        <label htmlFor="stack" className="text-sm text-[#16150f]">
          What are you building right now? <span className="text-[#8a8578]">(optional)</span>
        </label>
        <input id="stack" name="stack" maxLength={200} className={inputClass} />
      </div>
      {error && (
        <p className="mt-4 rounded-xl border border-[#b8431f]/40 bg-[#b8431f]/10 p-3 text-sm text-[#8a2f12]">{error}</p>
      )}
      <button
        type="submit"
        disabled={state === "sending"}
        className="mt-6 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#16150f] px-5 py-3.5 text-sm font-medium text-[#f7f4ec] transition-colors hover:bg-[#b8431f] disabled:cursor-wait disabled:opacity-60"
      >
        {state === "sending" ? "Saving" : full ? "Join the waitlist" : "Register free"}
        <svg viewBox="0 0 16 16" fill="none" aria-hidden className="size-3.5">
          <path d="M2 8h11M9 4l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <p className="mt-3 text-center text-xs text-[#8a8578]">
        No payment now. Your email is used for this session and nothing else.
      </p>
    </form>
  );
}
