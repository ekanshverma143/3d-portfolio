"use client";

import { useMemo, useState } from "react";

type Slot = { start: number; end: number };

type Props = {
  slots: Slot[];
  calendar: boolean;
  payments: boolean;
  price: number;
  error?: string | null;
};

const TZ = "Asia/Kolkata";

const dayLabel = (ms: number) =>
  new Date(ms).toLocaleDateString("en-IN", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" });

const timeLabel = (ms: number) =>
  new Date(ms).toLocaleTimeString("en-IN", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });

const input =
  "mt-2 h-11 w-full rounded-xl border border-[#ddd6c6] bg-[#fdfcf9] px-3.5 text-[15px] text-[#16150f] outline-none placeholder:text-[#a9a294] focus:border-[#b8431f]";

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

function loadCheckout(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) return resolve(true);
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function Booking({ slots, calendar, payments, price, error }: Props) {
  const [selected, setSelected] = useState<number | null>(null);
  const [state, setState] = useState<"idle" | "sending" | "paying">("idle");
  const [message, setMessage] = useState("");

  const grouped = useMemo(() => {
    const map = new Map<string, Slot[]>();
    for (const slot of slots) {
      const key = dayLabel(slot.start);
      map.set(key, [...(map.get(key) ?? []), slot]);
    }
    return [...map.entries()];
  }, [slots]);

  if (!calendar) {
    return (
      <div className="rounded-2xl border border-[#ddd6c6] bg-white p-6">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#8a8578]">Booking</p>
        <p className="mt-3 text-lg font-medium">Times open shortly</p>
        <p className="mt-2 text-sm leading-relaxed text-[#4a473f]">
          I am connecting my calendar to this page so you only ever see real openings. Email{" "}
          <a href="mailto:ekanshverma143@gmail.com?subject=Workshop%20slot" className="underline decoration-[#b8431f] underline-offset-3">
            ekanshverma143@gmail.com
          </a>{" "}
          and I will hold a time for you in the meantime.
        </p>
      </div>
    );
  }

  if (!slots.length) {
    return (
      <div className="rounded-2xl border border-[#ddd6c6] bg-white p-6">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#8a8578]">Booking</p>
        <p className="mt-3 text-lg font-medium">Every slot is taken</p>
        <p className="mt-2 text-sm leading-relaxed text-[#4a473f]">
          Nothing free in the next few weeks{error ? ` (${error})` : ""}. Email me and I will open a time for you.
        </p>
      </div>
    );
  }

  async function book(form: HTMLFormElement) {
    if (!selected) return;
    const data = new FormData(form);
    setMessage("");
    setState("sending");
    try {
      const res = await fetch("/api/workshop/book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          start: selected,
          name: data.get("name"),
          email: data.get("email"),
          whatsapp: data.get("whatsapp"),
          focus: data.get("focus"),
        }),
      });
      const payload = (await res.json()) as {
        error?: string;
        bookingId?: string;
        orderId?: string;
        keyId?: string;
        amount?: number;
        currency?: string;
        name?: string;
        email?: string;
      };
      if (!res.ok || !payload.orderId || !payload.keyId) {
        setMessage(payload.error || "Could not start the booking.");
        setState("idle");
        return;
      }

      const ready = await loadCheckout();
      if (!ready || !window.Razorpay) {
        setMessage("The payment window could not load. Check your connection and try again.");
        setState("idle");
        return;
      }

      setState("paying");
      const checkout = new window.Razorpay({
        key: payload.keyId,
        order_id: payload.orderId,
        amount: payload.amount,
        currency: payload.currency ?? "INR",
        name: "Ekansh Verma",
        description: "Workshop, two hours, one to one",
        prefill: { name: payload.name, email: payload.email },
        theme: { color: "#b8431f" },
        handler: async (response: { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string }) => {
          const verify = await fetch("/api/workshop/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              bookingId: payload.bookingId,
              orderId: response.razorpay_order_id,
              paymentId: response.razorpay_payment_id,
              signature: response.razorpay_signature,
            }),
          });
          const result = (await verify.json()) as { ok?: boolean; id?: string; error?: string };
          if (result.ok && result.id) {
            window.location.href = `/workshop/booked?id=${result.id}`;
            return;
          }
          setMessage(result.error || "The payment went through but the booking did not save. Email me.");
          setState("idle");
        },
        modal: {
          ondismiss: () => {
            setMessage("Payment closed. The slot is held for 15 minutes, so you can try again.");
            setState("idle");
          },
        },
      });
      checkout.open();
    } catch {
      setMessage("Could not start the booking. Try again.");
      setState("idle");
    }
  }

  return (
    <div className="rounded-2xl border border-[#ddd6c6] bg-white p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#8a8578]">Pick a time</p>
        <p className="font-mono text-[11px] text-[#8a8578]">two hours · ₹{price} · IST</p>
      </div>

      {!selected && (
        <div className="mt-4 max-h-[22rem] space-y-4 overflow-y-auto pr-1">
          {grouped.map(([day, daySlots]) => (
            <div key={day}>
              <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#a9a294]">{day}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {daySlots.map((slot) => (
                  <button
                    key={slot.start}
                    type="button"
                    onClick={() => setSelected(slot.start)}
                    className="cursor-pointer rounded-full border border-[#ddd6c6] px-3.5 py-2 text-sm text-[#16150f] transition-colors hover:border-[#16150f] hover:bg-[#16150f] hover:text-[#f7f4ec]"
                  >
                    {timeLabel(slot.start)} – {timeLabel(slot.end)}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {selected && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void book(e.currentTarget);
          }}
          className="mt-4"
        >
          <div className="flex items-baseline justify-between gap-3 rounded-xl bg-[#f7f4ec] px-4 py-3">
            <p className="text-sm font-medium">
              {dayLabel(selected)}, {timeLabel(selected)} – {timeLabel(selected + 2 * 60 * 60 * 1000)}
            </p>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="cursor-pointer text-xs text-[#8a8578] underline underline-offset-3 hover:text-[#16150f]"
            >
              change
            </button>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="name" className="text-sm">
                Name
              </label>
              <input id="name" name="name" required maxLength={80} autoComplete="name" className={input} />
            </div>
            <div>
              <label htmlFor="email" className="text-sm">
                Email
              </label>
              <input id="email" name="email" type="email" required maxLength={120} autoComplete="email" className={input} />
            </div>
          </div>
          <div className="mt-4">
            <label htmlFor="whatsapp" className="text-sm">
              WhatsApp <span className="text-[#8a8578]">(optional)</span>
            </label>
            <input id="whatsapp" name="whatsapp" inputMode="tel" maxLength={24} placeholder="+91 98765 43210" className={input} />
          </div>
          <div className="mt-4">
            <label htmlFor="focus" className="text-sm">
              What do you want to work on? <span className="text-[#8a8578]">(optional)</span>
            </label>
            <input id="focus" name="focus" maxLength={400} className={input} />
          </div>

          {message && <p className="mt-4 rounded-xl border border-[#b8431f]/40 bg-[#b8431f]/10 p-3 text-sm text-[#8a2f12]">{message}</p>}

          <button
            type="submit"
            disabled={state !== "idle" || !payments}
            className="mt-5 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#16150f] px-5 py-3.5 text-sm font-medium text-[#f7f4ec] transition-colors hover:bg-[#b8431f] disabled:cursor-wait disabled:opacity-60"
          >
            {state === "sending" ? "Holding the slot" : state === "paying" ? "Opening payment" : `Pay ₹${price} and book`}
          </button>
          <p className="mt-3 text-center text-xs text-[#8a8578]">
            {payments
              ? "Razorpay. The slot is yours the moment the payment clears."
              : "Payments open shortly. Email me and I will hold the slot."}
          </p>
        </form>
      )}
    </div>
  );
}
