"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";

type Player = { id: string; name: string };

const TABS = [
  { href: "/", label: "Practice", match: ["/", "/drills"] },
  { href: "/spots", label: "Study", match: ["/spots"] },
  { href: "/exploits", label: "Exploits", match: ["/exploits", "/mda", "/workshop"] },
  { href: "/hands", label: "Hands", match: ["/hands", "/live", "/library", "/upload"] },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [players, setPlayers] = useState<Player[]>([]);
  const [active, setActive] = useState("");
  const [prune, setPrune] = useState(true);

  useEffect(() => {
    const stored = window.localStorage.getItem("jesse-prune");
    if (stored === "0") setPrune(false);
    api<{ players: Player[]; activePlayerId: string }>("/api/session")
      .then((d) => {
        setPlayers(d.players);
        setActive(d.activePlayerId);
      })
      .catch(() => undefined);
    const onPrune = () => setPrune(window.localStorage.getItem("jesse-prune") !== "0");
    window.addEventListener("prune-changed", onPrune);
    return () => window.removeEventListener("prune-changed", onPrune);
  }, []);

  async function switchPlayer(id: string) {
    setActive(id);
    await api("/api/session", { method: "POST", body: JSON.stringify({ playerId: id }) });
    window.dispatchEvent(new Event("player-changed"));
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <strong>MTT EXPLOIT</strong>
          <span className="format-pill">MTT · 8-Max</span>
        </div>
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
              {p.name.split(" ").slice(-1)[0]}
            </button>
          ))}
          <span className={`prune-pill ${prune ? "on" : ""}`}>{prune ? "Jesse K <3% on" : "Jesse K <3% off"}</span>
          <button
            type="button"
            onClick={async () => {
              await fetch("/api/sign-out", { method: "POST", credentials: "same-origin" });
              window.location.assign("/unlock");
            }}
          >
            Sign out
          </button>
        </div>
      </header>
      <main className="main">{children}</main>
      <nav className="bottom-nav">
        {TABS.map((tab) => (
          <Link key={tab.href} href={tab.href} className={tab.match.includes(path) ? "active" : ""}>
            {tab.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
