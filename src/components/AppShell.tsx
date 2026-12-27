"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";

type Player = { id: string; name: string };

const NAV = [
  { href: "/", label: "Home" },
  { href: "/drills", label: "Train" },
  { href: "/spots", label: "Spots" },
  { href: "/workshop", label: "Lab" },
  { href: "/mda", label: "Pool" },
];

const MORE = [
  { href: "/live", label: "Live" },
  { href: "/library", label: "Library" },
  { href: "/upload", label: "Upload" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [players, setPlayers] = useState<Player[]>([]);
  const [active, setActive] = useState("jesse-burrell");
  const [viewer, setViewer] = useState("");
  const [hands, setHands] = useState(6800807);

  useEffect(() => {
    api<{ players: Player[]; activePlayerId: string; viewer: { name: string } }>("/api/session")
      .then((d) => {
        setPlayers(d.players);
        setActive(d.activePlayerId);
        setViewer(d.viewer?.name || "");
      })
      .catch(() => undefined);
    api<{ handsParsed?: number }>("/api/ready")
      .then((d) => {
        if (d.handsParsed) setHands(d.handsParsed);
      })
      .catch(() => undefined);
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
          <span>Live + Online · {hands.toLocaleString()}-hand MDA {viewer ? `· ${viewer}` : ""}</span>
        </div>
        <div className="player-switch">
          {players.map((p) => {
            const first = p.name.split(" ")[0];
            const collision = players.filter((x) => x.name.split(" ")[0] === first).length > 1;
            const label = collision ? p.name.split(" ").slice(-1)[0] : first;
            return (
              <button key={p.id} className={p.id === active ? "active" : ""} onClick={() => switchPlayer(p.id)}>
                {label}
              </button>
            );
          })}
        </div>
      </header>
      <nav className="side-nav">
        {[...NAV, ...MORE].map((n) => (
          <Link key={n.href} href={n.href} className={path === n.href ? "active" : ""}>
            {n.label}
          </Link>
        ))}
      </nav>
      <main className="main">{children}</main>
      <nav className="bottom-nav">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} className={path === n.href ? "active" : ""}>
            {n.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
