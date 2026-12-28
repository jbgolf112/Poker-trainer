"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";

type Player = { id: string; name: string };

const TABS = [
  { href: "/", label: "Practice", match: ["/", "/drills", "/mistakes"] },
  { href: "/spots", label: "Study", match: ["/spots", "/workshop"] },
  { href: "/exploits", label: "Live vs Online", match: ["/exploits", "/mda"] },
  { href: "/live", label: "Log Hand", match: ["/live", "/hands", "/library", "/upload"] },
];

function shortName(name: string) {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0]}`;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [players, setPlayers] = useState<Player[]>([]);
  const [active, setActive] = useState("");
  const drill = path === "/drills" || path === "/";

  useEffect(() => {
    api<{ players: Player[]; activePlayerId: string }>("/api/session")
      .then((d) => {
        setPlayers(d.players);
        setActive(d.activePlayerId);
      })
      .catch(() => undefined);
  }, []);

  async function switchPlayer(id: string) {
    setActive(id);
    await api("/api/session", { method: "POST", body: JSON.stringify({ playerId: id }) });
    window.dispatchEvent(new Event("player-changed"));
  }

  return (
    <div className={`app-shell ${drill ? "drill-shell" : ""}`}>
      <header className="topbar">
        <Link href="/" className="brand">
          <span className="brand-mark">W</span>
          <strong>MTT Trainer</strong>
        </Link>
        <nav className="top-tabs">
          {TABS.map((tab) => (
            <Link key={tab.href} href={tab.href} className={tab.match.includes(path) ? "active" : ""}>
              {tab.label}
            </Link>
          ))}
        </nav>
        <div className="player-switch">
          {players.map((p) => (
            <button key={p.id} className={p.id === active ? "active" : ""} onClick={() => switchPlayer(p.id)}>
              {shortName(p.name)}
            </button>
          ))}
          <button
            type="button"
            className="sign-out"
            onClick={async () => {
              await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
              window.location.replace("/login");
            }}
          >
            Sign out
          </button>
        </div>
      </header>
      <main className="main">{children}</main>
      {!drill && (
        <nav className="bottom-nav">
          {TABS.map((tab) => (
            <Link key={tab.href} href={tab.href} className={tab.match.includes(path) ? "active" : ""}>
              {tab.label}
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}
