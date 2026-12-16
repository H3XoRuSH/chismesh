import { ids, names, solve, friends, type Board, type Edge } from "./game.ts";

export const modes = [
  "Classic",
  "Keeper",
  "Slow",
  "One-way",
  "Mixed",
  "Surprise",
] as const;
export type Mode = (typeof modes)[number];

function randomSource(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

// Different degree sequences guarantee different undirected graphs even after relabeling.
export function signature(b: Board) {
  const d = b.cast.map(() => 0);
  for (const [a, c] of b.edges) {
    d[a]++;
    d[c]++;
  }
  return d.sort().join("");
}

export function connected(b: Board) {
  const seen = new Set([0]);
  for (const i of seen) {
    for (const [a, c] of b.edges) {
      if (a === i) seen.add(c);
      if (c === i) seen.add(a);
    }
  }
  return seen.size === b.cast.length;
}

export function evaluate(b: Board) {
  if (!connected(b)) return "Disconnected map";
  const { wins, close, singles } = solve(b);
  if (singles.length) return "One starter can solve it";
  if (!wins.length || wins.length > 3) return "Expected 1 to 3 winning pairs";
  if (!close) return "No one-pick rescue";
  const degree = ids.map((i) => (i === b.keeper ? 0 : friends(b, i).length));
  const top = degree.toSorted((a, c) => c - a);
  if (wins.some(([a, c]) => degree[a] + degree[c] === top[0] + top[1]))
    return "Top two hubs win";
  return "";
}

export function generate(
  seed: number,
  mode: Mode,
  maxWins = 3,
  avoid: string[] = [],
  rosterSize = names.length,
): Board {
  const random = randomSource(seed);
  function shuffle<T>(items: T[]) {
    const result = items.slice();
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  for (let trial = 0; trial < 5000; trial++) {
    // One diagonal at most per cell, and only adjacent grid points.
    const candidates: Edge[] = [];
    for (const i of ids) {
      if (i % 4 < 3) candidates.push([i, i + 1]);
      if (i < 12) candidates.push([i, i + 4]);
      if (i < 12 && i % 4 < 3 && random() < 0.52)
        candidates.push(random() < 0.5 ? [i, i + 5] : [i + 1, i + 4]);
    }
    const parent = ids.slice();
    function root(i: number): number {
      return parent[i] === i ? i : root(parent[i]);
    }
    const tree: Edge[] = [],
      extra: Edge[] = [];
    for (const e of shuffle(candidates)) {
      const a = root(e[0]),
        c = root(e[1]);
      if (a === c) extra.push(e);
      else {
        parent[a] = c;
        tree.push(e);
      }
    }
    const edges = shuffle(
      tree.concat(extra.slice(0, 1 + Math.floor(random() * 4))),
    );
    const b: Board = { edges, cast: shuffle(ids) };
    if (avoid.includes(signature(b))) continue;
    const interior = shuffle(ids.filter((i) => friends(b, i).length >= 2));
    if (mode === "Keeper" || mode === "Mixed") b.keeper = interior.pop();
    if (mode === "Slow" || mode === "Mixed") b.slow = interior.pop();
    if (mode === "Surprise") {
      b.secret = shuffle(ids.filter((i) => friends(b, i).length === 1))[0];
      if (b.secret === undefined) continue;
    }
    if (mode === "One-way" || mode === "Mixed") {
      const count = mode === "Mixed" ? 2 : 4;
      for (let k = 0; k < count; k++) {
        const [a, c] = edges[k];
        edges[k] = random() < 0.5 ? [a, c, 1] : [c, a, 1];
      }
    }
    if (!evaluate(b) && (maxWins === 3 || solve(b).wins.length <= maxWins)) {
      // Draw after validation so expanding the roster never changes a seed's links or roles.
      if (rosterSize > ids.length) {
        const roster = shuffle(Array.from({ length: rosterSize }, (_, i) => i));
        b.cast = b.cast.map((i) => roster[i]);
      }
      return b;
    }
  }
  throw Error("No qualifying board for " + seed + " / " + mode);
}
