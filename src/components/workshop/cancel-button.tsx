"use client";

import { useState } from "react";

export function CancelButton({ id, label }: { id: string; label: string }) {
  const [confirming, setConfirming] = useState(false);

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="cursor-pointer rounded-full border border-line-strong px-3 py-1 text-xs text-muted transition-colors hover:border-signal/60 hover:text-signal"
      >
        Cancel
      </button>
    );
  }

  return (
    <form action="/api/owner/workshop/cancel" method="post" className="inline-flex items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <span className="text-xs text-muted">Cancel {label}?</span>
      <button type="submit" className="cursor-pointer rounded-full bg-signal px-3 py-1 text-xs font-medium text-white">
        Yes, cancel
      </button>
      <button type="button" onClick={() => setConfirming(false)} className="cursor-pointer text-xs text-faint hover:text-fg">
        Keep
      </button>
    </form>
  );
}
