"use client";

import { FormEvent, useEffect, useState } from "react";

export default function LoginPage() {
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [setup, setSetup] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/auth/status", { credentials: "same-origin" })
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as { configured?: boolean; authenticated?: boolean };
        if (res.status === 503 || data.configured === false) {
          setSetup(true);
          return;
        }
        if (data.authenticated) window.location.replace(nextPath());
      })
      .catch(() => undefined);
  }, []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (res.status === 503) {
        setSetup(true);
        return;
      }
      if (!res.ok) {
        setError(data.error || "Wrong password");
        return;
      }
      window.location.replace(nextPath());
    } catch {
      setError("Could not sign in");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-screen">
      <form className="login-card" onSubmit={onSubmit}>
        <p className="login-kicker">Shared study access</p>
        <h1>Poker Sim Trainer</h1>
        {setup ? (
          <p className="login-error">Setup required. The shared password is not configured yet.</p>
        ) : (
          <>
            <label className="login-label" htmlFor="trainer-password">
              Password
            </label>
            <div className="login-field">
              <input
                id="trainer-password"
                name="password"
                type={show ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button type="button" className="login-toggle" onClick={() => setShow((v) => !v)}>
                {show ? "Hide" : "Show"}
              </button>
            </div>
            {error ? <p className="login-error">{error}</p> : null}
            <button className="btn start-btn login-submit" type="submit" disabled={busy || !password}>
              Sign in
            </button>
          </>
        )}
      </form>
    </main>
  );
}

function nextPath() {
  const next = new URLSearchParams(window.location.search).get("next") || "/";
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/login")) return "/";
  return next;
}
