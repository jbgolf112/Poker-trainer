"use client";

import { useEffect, useRef, useState } from "react";

const PROFILES = [
  { slug: "jesse-burrell", label: "Jesse Burrell" },
  { slug: "jesse-kertland", label: "Jesse Kertland" },
  { slug: "stephanie", label: "Stephanie" },
];

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"];

export function UnlockScreen({ onUnlock }: { onUnlock: (profile?: string) => void }) {
  const [code, setCode] = useState("");
  const [profile, setProfile] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  async function submit(next = code) {
    if (next.length !== 4 || busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: next }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setCode("");
        setError(data.error || "Wrong code");
        return;
      }
      onUnlock(profile || undefined);
    } catch {
      setError("Could not unlock. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function pushDigit(digit: string) {
    if (busy) return;
    setError("");
    setCode((prev) => {
      const next = (prev + digit).slice(0, 4);
      if (next.length === 4) queueMicrotask(() => submit(next));
      return next;
    });
  }

  return (
    <div className="unlock-screen">
      <div className="unlock-card">
        <p className="tiny">MTT EXPLOIT</p>
        <h1>Enter access code</h1>
        <p className="muted">Unlock the trainer on this device for 30 days.</p>
        <div className="unlock-profiles">
          {PROFILES.map((p) => (
            <button
              key={p.slug}
              type="button"
              className={profile === p.slug ? "active" : ""}
              onClick={() => setProfile(p.slug)}
            >
              {p.label}
            </button>
          ))}
        </div>
        <input
          ref={inputRef}
          className="unlock-input"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          maxLength={4}
          value={code}
          aria-label="4-digit access code"
          onChange={(e) => {
            const next = e.target.value.replace(/\D/g, "").slice(0, 4);
            setError("");
            setCode(next);
            if (next.length === 4) submit(next);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
          }}
        />
        <div className="unlock-dots" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className={code.length > i ? "filled" : ""} />
          ))}
        </div>
        {error ? <p className="unlock-error">{error}</p> : <p className="unlock-error">&nbsp;</p>}
        <div className="unlock-pad">
          {KEYS.map((key, i) =>
            key === "" ? (
              <span key={`empty-${i}`} />
            ) : (
              <button
                key={key}
                type="button"
                onClick={() => {
                  if (key === "⌫") {
                    setCode((prev) => prev.slice(0, -1));
                    setError("");
                    return;
                  }
                  pushDigit(key);
                }}
              >
                {key}
              </button>
            ),
          )}
        </div>
      </div>
    </div>
  );
}
