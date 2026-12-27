"use client";

import { FormEvent, useState } from "react";

function safeNextPath(): string {
  const next = new URLSearchParams(window.location.search).get("next") ?? "/";
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/unlock")) return "/";
  return next;
}

export default function UnlockPage() {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/unlock", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!res.ok) {
        setBusy(false);
        return;
      }
      window.location.assign(safeNextPath());
    } catch {
      setBusy(false);
    }
  }

  return (
    <div className="unlock-screen">
      <form className="unlock-card" onSubmit={onSubmit}>
        <strong>MTT EXPLOIT</strong>
        <input
          type="password"
          name="password"
          autoComplete="current-password"
          autoFocus
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          aria-label="Password"
        />
        <button className="btn primary" type="submit" disabled={busy || password.length === 0}>
          Unlock
        </button>
      </form>
    </div>
  );
}
