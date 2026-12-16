import { ArrowRight, LockKeyhole, Hourglass, Star, EyeOff } from "lucide-react";
import { friends, ids, nameOf, type Board, type Result } from "../lib/game";
import { Face } from "./Art";

export function rules(b: Board) {
  const items = [];
  if (b.keeper !== undefined)
    items.push({
      Icon: LockKeyhole,
      text: nameOf(b, b.keeper) + " hears but never tells.",
      roleLabel: "Keeper",
      id: b.keeper,
    });
  if (b.slow !== undefined)
    items.push({
      Icon: Hourglass,
      text: nameOf(b, b.slow) + " waits an extra round to tell.",
      roleLabel: "Waits an extra round to tell",
      id: b.slow,
    });
  if (b.secret !== undefined)
    items.push({
      Icon: EyeOff,
      text: "Keep it from " + nameOf(b, b.secret) + "! Reach everyone else.",
      roleLabel: "Keep it a secret from them",
      id: b.secret,
    });
  if (b.edges.some((e) => e[2]))
    items.push({
      Icon: ArrowRight,
      text: "Follow arrows on one-way links.",
      roleLabel: "",
      id: -1,
    });
  return items;
}

type Props = {
  b: Board;
  picks: number[];
  choose: (i: number) => void;
  locked: boolean;
  result?: Result;
  round: number;
  playing?: boolean;
};

export function MapView({
  b,
  picks,
  choose,
  locked,
  result,
  round,
  playing = false,
}: Props) {
  const x = (i: number) => 50 + (i % 4) * 100;
  const y = (i: number) => 48 + Math.floor(i / 4) * 100;
  const seen = (i: number) =>
    result && result.heard[i] >= 0 && result.heard[i] <= round;
  const done = result && result.turns === round;
  const roles = rules(b);
  return (
    <section aria-label="Neighbors" className="map">
      <svg
        className="roads"
        viewBox="0 0 400 400"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {b.edges.map(([a, c, one]) => {
          const dx = x(c) - x(a),
            dy = y(c) - y(a);
          const source =
            result && result.heard[a] > result.heard[c] && !one ? c : a;
          const dest = source === a ? c : a;
          const carries =
            result &&
            result.heard[source] >= 0 &&
            source !== b.keeper &&
            result.heard[source] + (source === b.slow ? 2 : 1) ===
              result.heard[dest];
          const active = carries && seen(dest);
          const traveling =
            playing && carries && result.heard[dest] === round + 1;
          const length = Math.hypot(dx, dy);
          const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
          return (
            <g
              key={a + "-" + c}
              className={active ? "active" : ""}
              transform={`translate(${x(a)} ${y(a)}) rotate(${angle})`}
            >
              <line x2={length} />
              {traveling && (
                <g
                  className="travel"
                  transform={
                    source === a
                      ? undefined
                      : `translate(${length} 0) scale(-1 1)`
                  }
                >
                  {/* Start and end just behind the rims of the two portraits. */}
                  <line
                    x1={24}
                    x2={length - 24}
                    pathLength={1}
                    className="trail"
                  />
                  <line
                    x1={24}
                    x2={length - 24}
                    pathLength={1}
                    className="whisper"
                  />
                </g>
              )}
              {one && (
                <path
                  d="M-4 -6L4 0L-4 6"
                  transform={`translate(${length / 2 + (dx === 0 ? Math.sign(dy) * 7 : 0)} 0)`}
                />
              )}
            </g>
          );
        })}
      </svg>
      {ids.map((i) => {
        const role = roles.find((r) => r.id === i);
        const selected = picks.includes(i);
        const title = nameOf(b, i);
        const heard = seen(i);
        const state = selected
          ? "Starter"
          : heard
            ? "Round " + result!.heard[i]
            : done
              ? "Missed"
              : "";
        const banned = i === b.secret;
        const contacts = friends(b, i).map((j) => nameOf(b, j));
        const tells =
          i === b.keeper || !contacts.length
            ? "Doesn’t pass it on"
            : "Tells " + contacts.join(", ");
        return (
          <button
            key={i}
            type="button"
            data-person={i}
            className={[
              "person",
              selected ? "picked" : "",
              heard ? "informed" : "",
              banned && heard ? "leak" : "",
            ].join(" ")}
            style={{ left: x(i) / 4 + "%", top: y(i) / 4 + "%" }}
            aria-pressed={selected}
            aria-disabled={locked || banned}
            aria-label={[
              title,
              role?.roleLabel,
              banned && !heard && done ? "Secret kept" : state,
              tells,
            ]
              .filter(Boolean)
              .join(". ")}
            onClick={() => {
              if (!locked && !banned) choose(i);
            }}
          >
            <span className="portrait">
              <Face id={b.cast[i]} />
              {role && (
                <span className="role">
                  <role.Icon size={15} />
                </span>
              )}
              {state && (
                <span className="badge">
                  {selected ? (
                    <Star fill="currentColor" size={15} />
                  ) : heard ? (
                    result!.heard[i]
                  ) : banned ? (
                    "✓"
                  ) : (
                    "?"
                  )}
                </span>
              )}
            </span>
            <span className="tag">{title}</span>
          </button>
        );
      })}
    </section>
  );
}
