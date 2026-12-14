import Link from "next/link";

export function OwnerTabs({ active }: { active: "visitors" | "studio" | "workshop" }) {
  const tab = (href: string, label: string, on: boolean) => (
    <Link
      href={href}
      aria-current={on ? "page" : undefined}
      className={`rounded-full px-4 py-2 text-sm transition-colors ${on ? "bg-fg text-ink" : "text-muted hover:text-fg"}`}
    >
      {label}
    </Link>
  );
  return (
    <nav aria-label="Owner sections" className="inline-flex rounded-full border border-line-strong p-1">
      {tab("/owner", "Visitors", active === "visitors")}
      {tab("/owner/workshop", "Workshop", active === "workshop")}
      {tab("/owner/studio", "Studio", active === "studio")}
    </nav>
  );
}
