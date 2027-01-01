"use client";

import Link from "next/link";

export default function HandsHubPage() {
  return (
    <div className="hub">
      <div>
        <p className="tiny">Hands</p>
        <h1>Log, upload, and review.</h1>
      </div>
      <div className="hub-grid">
        <Link href="/live" className="hub-card">
          <span className="hub-icon" style={{ background: "#14b8a6" }}>
            ✎
          </span>
          <span>
            <strong>Live Logger</strong>
            <span className="tiny">5 taps: stack, seat, cards, action, save.</span>
          </span>
        </Link>
        <Link href="/upload" className="hub-card">
          <span className="hub-icon" style={{ background: "#ef4444" }}>
            ↑
          </span>
          <span>
            <strong>Upload HH</strong>
            <span className="tiny">Import PokerStars, WPN, CoinPoker, iPoker.</span>
          </span>
        </Link>
        <Link href="/library" className="hub-card">
          <span className="hub-icon" style={{ background: "#22c55e" }}>
            ▤
          </span>
          <span>
            <strong>Library</strong>
            <span className="tiny">Replay saved hands and leak notes.</span>
          </span>
        </Link>
      </div>
    </div>
  );
}
