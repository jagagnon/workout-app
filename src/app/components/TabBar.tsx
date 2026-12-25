"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/", label: "Home", under: [], d: "M3 11 12 3.5 21 11M5.5 9.5V20h13V9.5M10 20v-5.5h4V20" },
  { href: "/log", label: "Log a session", under: [], d: "M6.5 7v10M17.5 7v10M3 9.5v5M21 9.5v5M6.5 12h11" },
  { href: "/prs", label: "Records", under: ["/exercise"], d: "M7.5 4h9v5.5a4.5 4.5 0 0 1-9 0V4ZM7.5 5.5H4c0 3.5 1.5 5 4 5M16.5 5.5H20c0 3.5-1.5 5-4 5M12 14v3.5M8.5 20h7M9.5 20c0-1.6 1-2.5 2.5-2.5s2.5.9 2.5 2.5" },
  { href: "/sessions", label: "Sessions", under: [], d: "M4 6h16v14H4V6ZM4 10.5h16M8.5 3.5V8M15.5 3.5V8" },
];

// Not on /log: a stray thumb mid-set must not leave the workout.
export function TabBar() {
  const path = usePathname();
  if (path === "/log" || path === "/login") return null;
  return (
    <nav className="tabbar" aria-label="Main">
      {TABS.map((t) => {
        const here = path === t.href || t.under.some((u) => path.startsWith(u));
        return (
          <Link key={t.href} href={t.href} aria-label={t.label} title={t.label} aria-current={here ? "page" : undefined}>
            <svg viewBox="0 0 24 24" aria-hidden><path d={t.d} /></svg>
          </Link>
        );
      })}
    </nav>
  );
}
