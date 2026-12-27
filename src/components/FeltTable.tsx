"use client";

const SEATS = [
  { pos: "UTG", x: 50, y: 8 },
  { pos: "HJ", x: 82, y: 22 },
  { pos: "CO", x: 90, y: 52 },
  { pos: "BTN", x: 72, y: 82 },
  { pos: "SB", x: 28, y: 82 },
  { pos: "BB", x: 10, y: 52 },
  { pos: "LJ", x: 18, y: 22 },
];

export function FeltTable({
  heroPos,
  villainPos,
  heroCards,
  stackBb,
  pot,
  blinds,
  icm,
  format,
}: {
  heroPos: string;
  villainPos: string;
  heroCards: string;
  stackBb: number;
  pot: string;
  blinds: string;
  icm: string;
  format: string;
}) {
  return (
    <div className="felt">
      {SEATS.map((s) => (
        <div
          key={s.pos}
          className={`seat ${s.pos === heroPos ? "hero" : ""}`}
          style={{ left: `${s.x}%`, top: `${s.y}%` }}
        >
          <div>{s.pos}</div>
          <div className="tiny">{s.pos === heroPos ? heroCards : s.pos === villainPos ? "villain" : `${stackBb}bb`}</div>
        </div>
      ))}
      <div className="pot">
        <div>{pot}</div>
        <div className="tiny">{blinds}</div>
        <div className="tiny">
          {stackBb}bb · {icm} · {format}
        </div>
      </div>
    </div>
  );
}
