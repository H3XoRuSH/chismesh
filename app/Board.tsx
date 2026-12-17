import {
  ArrowRight,
  LockKeyhole,
  Hourglass,
  Star,
  EyeOff,
  Clock3,
  MessagesSquare,
  Users,
} from "lucide-react";
import {
  canStart,
  friends,
  ids,
  nameOf,
  type Board,
  type Result,
} from "../lib/game";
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
  if (b.latecomer !== undefined)
    items.push({
      Icon: Clock3,
      text: nameOf(b, b.latecomer) + " must first hear it in round 3.",
      roleLabel: "Latecomer, must first hear it in round 3",
      id: b.latecomer,
    });
  if (b.skeptic !== undefined)
    items.push({
      Icon: MessagesSquare,
      text: nameOf(b, b.skeptic) + " needs two friends to confirm it.",
      roleLabel: "Skeptic, needs two different sources",
      id: b.skeptic,
    });
  if (b.bff)
    items.push({
      Icon: Users,
      text:
        b.bff.map((i) => nameOf(b, i)).join(" and ") +
        " must hear it in the same round.",
      roleLabel: "Mag-BFF, must hear it together",
      id: b.bff[0],
      partner: b.bff[1],
    });
  return items;
}

type Props = {
  b: Board;
  picks: number[];
  choose: (i: number) => void;
  onBlocked?: (i: number) => void;
  locked: boolean;
  result?: Result;
  round: number;
  playing?: boolean;
  editLinks?: boolean;
};

export function MapView({
  b,
  picks,
  choose,
  onBlocked,
  locked,
  result,
  round,
  playing = false,
  editLinks = false,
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
            result &&
            !one &&
            result.heard[c] >= 0 &&
            (result.heard[a] < 0 || result.heard[a] > result.heard[c])
              ? c
              : a;
          const dest = source === a ? c : a;
          const arrival =
            result && result.heard[source] >= 0 && source !== b.keeper
              ? result.heard[source] + (source === b.slow ? 2 : 1)
              : -1;
          const carries =
            result &&
            arrival > 0 &&
            (arrival === result.heard[dest] ||
              (dest === b.skeptic && arrival === result.firstReport));
          const active = carries && arrival <= round;
          const traveling = playing && carries && arrival === round + 1;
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
        const role = roles.find((r) => r.id === i || r.partner === i);
        const selected = picks.includes(i);
        const title = nameOf(b, i);
        const heard = seen(i);
        const pending =
          i === b.skeptic &&
          !heard &&
          result &&
          result.firstReport > 0 &&
          result.firstReport <= round;
        const state = selected
          ? "Starter"
          : heard
            ? "Round " + result!.heard[i]
            : pending
              ? "One of two sources"
              : done
                ? "Missed"
                : "";
        const banned = !editLinks && !canStart(b, i);
        const failed =
          done &&
          ((i === b.latecomer && result.early) ||
            (b.bff?.includes(i) && result.apart) ||
            (i === b.secret && result.leaked));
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
              failed ? "leak" : "",
            ].join(" ")}
            style={{ left: x(i) / 4 + "%", top: y(i) / 4 + "%" }}
            aria-pressed={selected}
            aria-disabled={locked || banned}
            aria-label={[
              title,
              role?.roleLabel,
              i === b.secret && !heard && done ? "Secret kept" : state,
              tells,
            ]
              .filter(Boolean)
              .join(". ")}
            onClick={() => {
              if (locked) return;
              if (banned) onBlocked?.(i);
              else choose(i);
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
                  ) : pending ? (
                    "½"
                  ) : i === b.secret ? (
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
