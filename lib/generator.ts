import {
  ids,
  names,
  solve,
  friends,
  canStart,
  samePair,
  type Board,
  type Edge,
} from "./game.ts";
import {
  bridgeCount,
  coverage,
  decoyTier,
  relevantArrows,
} from "./quality.ts";

export const twists = ["Latecomer", "Skeptic", "Mag-BFF"] as const;
export type Twist = (typeof twists)[number];
export const expertBases = ["Keeper", "Slow", "One-way", "Surprise"] as const;
export type ExpertBase = (typeof expertBases)[number];
export const expertCombos = expertBases.flatMap((mode) =>
  twists.map((twist) => ({ mode, twist })),
);
export const legacyModes = [
  "Classic",
  "Keeper",
  "Slow",
  "One-way",
  "Mixed",
  "Surprise",
] as const;
export const modes = [...legacyModes, ...twists] as const;
export type Mode = (typeof modes)[number];
export const expertModes = [...expertBases, ...twists] as const;
export type Difficulty = "Normal" | "Expert";
export type GeneratorRevision = 1 | 2;
export const currentVersion: GeneratorRevision = 2;
type GeneratorVersion = Difficulty | "Legacy";

function randomSource(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function mixSeed(seed: number) {
  let x = seed >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

// Deterministic v2 cast draw decoupled from graph trial count so session.ts
// can check cast-overlap before running generate().
export function castForSeed(seed: number, rosterSize = names.length) {
  const random = randomSource(mixSeed((seed ^ 0x9e3779b9) >>> 0));
  const pool = Array.from({ length: rosterSize }, (_, i) => i);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, ids.length);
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

function forcedStart(b: Board) {
  const incoming = ids.map(() => 0);
  for (const [a, c, one] of b.edges) {
    if (a !== b.keeper && a !== b.secret && a !== b.latecomer) incoming[c]++;
    if (!one && c !== b.keeper && c !== b.secret && c !== b.latecomer)
      incoming[a]++;
  }
  return incoming.some(
    (n, i) => i !== b.secret && n < (i === b.skeptic ? 2 : 1),
  );
}

// A rule must affect a legal pair even when all the other rules still apply.
function relevantRules(
  b: Board,
  { wins }: ReturnType<typeof solve>,
  version: GeneratorRevision = currentVersion,
) {
  function changes(relaxed: Board, excludeKeeper = false) {
    const alternatives = solve(relaxed).wins.filter((pair) =>
      pair.every(
        (i) => canStart(b, i) && (!excludeKeeper || i !== b.keeper),
      ),
    );
    return (
      alternatives.length !== wins.length ||
      alternatives.some((pair) => !wins.some((w) => samePair(w, pair)))
    );
  }
  for (const role of [
    "slow",
    "keeper",
    "secret",
    "latecomer",
    "skeptic",
    "bff",
  ] as const)
    if (
      b[role] !== undefined &&
      !changes({ ...b, [role]: undefined }, version >= 2 && role === "keeper")
    )
      return false;
  return (
    !b.edges.some((e) => e[2]) ||
    changes({ ...b, edges: b.edges.map(([a, c]) => [a, c]) })
  );
}

function isSingleBff(b: Board, pair: [number, number]) {
  return !!b.bff && b.bff.includes(pair[0]) !== b.bff.includes(pair[1]);
}

function inspectBoard(
  b: Board,
  difficulty: GeneratorVersion = "Normal",
  maxWins = 3,
  version: GeneratorRevision = currentVersion,
): { issue: string; stats?: ReturnType<typeof solve> } {
  if (!connected(b)) return { issue: "Disconnected map" };
  const legacy = difficulty === "Legacy";
  const expert = difficulty === "Expert";
  const v2 = !legacy && version >= 2;
  if (
    expert &&
    ((b.skeptic === undefined && b.latecomer === undefined && !b.bff) ||
      (b.keeper === undefined &&
        b.slow === undefined &&
        b.secret === undefined &&
        !b.edges.some((e) => e[2])))
  )
    return { issue: "Expert needs a new role and a second rule" };
  if (!legacy && forcedStart(b))
    return { issue: "A neighbor lacks incoming sources" };
  const stats = solve(b);
  const { wins, near, traps, close, singles } = stats;
  if (singles.length) return { issue: "One starter can solve it" };
  const limit = Math.min(maxWins, expert ? 1 : legacy ? 3 : 2);
  if (!wins.length || wins.length > limit)
    return {
      issue:
        limit === 1
          ? "Expected one winning pair"
          : "Expected 1 to " + limit + " winning pairs",
    };
  const validTraps = v2 ? traps.filter((p) => !isSingleBff(b, p)) : traps;
  const trapClose =
    !legacy &&
    validTraps.some((p) => wins.some((w) => w.some((i) => p.includes(i))));
  if (!close && !trapClose) return { issue: "No one-pick rescue" };
  if (!legacy && b.keeper !== undefined && wins.some((p) => p.includes(b.keeper!)))
    return { issue: "Keeper cannot win as a starter" };
  const degree = ids.map((i) =>
    i === b.keeper || (!legacy && !canStart(b, i)) ? 0 : friends(b, i).length,
  );
  const top = degree.toSorted((a, c) => c - a);
  if (wins.some(([a, c]) => degree[a] + degree[c] === top[0] + top[1]))
    return { issue: "Top two hubs win" };
  if (legacy) return { issue: "", stats };
  if (b.bff && wins.some((pair) => samePair(pair, b.bff!)))
    return { issue: "Starting both friends bypasses the timing puzzle" };
  const decoys = [...near, ...validTraps].filter((pair) =>
    wins.every((w) => w.every((i) => !pair.includes(i))),
  );
  if (!decoys.length) return { issue: "No independent near miss" };
  if (
    expert &&
    !decoys.some(([a, c]) => degree[a] + degree[c] >= top[1] + top[2])
  )
    return { issue: "No strong independent decoy" };
  if (!relevantRules(b, stats, version))
    return { issue: "A rule does not change the solution" };
  return { issue: "", stats };
}

export function evaluate(
  b: Board,
  difficulty: GeneratorVersion = "Normal",
  maxWins = 3,
  version: GeneratorRevision = currentVersion,
) {
  return inspectBoard(b, difficulty, maxWins, version).issue;
}

function qualityPenalty(
  b: Board,
  difficulty: Difficulty,
  mode: Mode,
  stats: ReturnType<typeof solve>,
  version: GeneratorRevision,
) {
  const expert = difficulty === "Expert";
  const { wins, near, traps } = stats;
  const cov = coverage(b, wins, version);
  const bridges = bridgeCount(b);
  const arrows = b.edges.filter((e) => e[2]).length;
  const relArrows = arrows ? relevantArrows(b, wins) : 0;
  let penalty = 0;

  if (version === 1) {
    if (cov.forced) penalty += 10;
    if (expert) {
      if (cov.bottleneck) penalty += 5;
      if (cov.greedy) penalty += 5;
      if (bridges > 5) penalty += 2;
      if (arrows >= 2 && relArrows < 2) penalty += 3;
    } else {
      if (mode !== "Classic" && mode !== "Keeper" && cov.bottleneck)
        penalty += 4;
      if (cov.greedy) penalty += 2;
      if (bridges > (mode === "Classic" ? 8 : 6)) penalty += 2;
      if (arrows >= 2 && relArrows < 2) penalty += 3;
    }
    return penalty;
  }

  // v2: stronger forced penalty, tie-breaker against double-forced starters,
  // proportional greedy/bottleneck scoring, pair-aware Skeptic, and decoy tiers.
  if (cov.forced) penalty += expert ? 12 : 10;
  if (cov.doubleForced) penalty += 0.5;
  if (expert) {
    penalty += Math.round(5 * cov.bottleneckShare);
    penalty += Math.round(6 * cov.greedyShare);
    if (bridges > 5) penalty += 2;
    if (arrows >= 2 && relArrows < 2) penalty += 3;
  } else {
    if (mode !== "Classic" && mode !== "Keeper")
      penalty += Math.round(4 * cov.bottleneckShare);
    penalty += Math.round(3 * cov.greedyShare);
    if (bridges > (mode === "Classic" ? 8 : 6)) penalty += 2;
    if (arrows >= 2 && relArrows < 2) penalty += 3;
  }

  const routes = ids.map((i) => friends(b, i));
  const degree = ids.map((i) =>
    i === b.keeper || !canStart(b, i) ? 0 : routes[i].length,
  );
  const top = degree.toSorted((a, c) => c - a);
  const strongThreshold = top[1] + top[2];
  let bestTier = 0;
  for (const pair of near) {
    if (!wins.every((w) => w.every((i) => !pair.includes(i)))) continue;
    if (expert && degree[pair[0]] + degree[pair[1]] < strongThreshold) continue;
    bestTier = 4;
    break;
  }
  if (bestTier < 4) {
    for (const pair of traps) {
      if (!wins.every((w) => w.every((i) => !pair.includes(i)))) continue;
      if (expert && degree[pair[0]] + degree[pair[1]] < strongThreshold)
        continue;
      const tier = decoyTier(b, pair, false, routes);
      if (tier > bestTier) bestTier = tier;
      if (bestTier >= 3) break;
    }
  }
  if (expert) {
    if (bestTier <= 0) penalty += 10;
    else if (bestTier === 1) penalty += 6;
    else if (bestTier === 2) penalty += 1;
  } else {
    if (bestTier <= 1) penalty += 4;
    else if (bestTier === 2) penalty += 1;
  }

  return penalty;
}

function distancesFrom(edges: Edge[], start: number) {
  const adj = ids.map(() => [] as number[]);
  for (const [a, c] of edges) {
    adj[a].push(c);
    adj[c].push(a);
  }
  const dist = ids.map(() => Infinity);
  dist[start] = 0;
  const queue = [start];
  for (let head = 0; head < queue.length; head++) {
    const u = queue[head];
    for (const v of adj[u]) {
      if (dist[v] === Infinity) {
        dist[v] = dist[u] + 1;
        queue.push(v);
      }
    }
  }
  return dist;
}

type GenerationOptions = {
  difficulty?: GeneratorVersion;
  rosterSize?: number;
  maxWins?: number;
  avoid?: string[];
  version?: GeneratorRevision;
  twist?: Twist;
};

export function generate(
  seed: number,
  mode: Mode,
  options: GenerationOptions = {},
): Board {
  const {
    maxWins = 3,
    avoid = [],
    rosterSize = names.length,
    difficulty = "Normal",
    version = currentVersion,
    twist: explicitTwist,
  } = options;
  if (difficulty === "Expert" && !expertModes.some((m) => m === mode))
    throw Error("Unsupported Expert rule: " + mode);
  if (
    explicitTwist !== undefined &&
    (difficulty !== "Expert" || !expertBases.some((m) => m === mode))
  )
    throw Error("Explicit twist requires Expert difficulty and a base rule");
  const legacy = difficulty === "Legacy";
  const v2 = !legacy && version >= 2;
  const random = randomSource(legacy ? seed : mixSeed(seed));
  function shuffle<T>(items: readonly T[]) {
    const result = items.slice();
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  const expert = difficulty === "Expert";
  const newRule = twists.find((t) => t === mode);
  // Choose Expert rule pairing once so rejection rates do not skew which pairs appear.
  const base =
    !legacy && expert && newRule
      ? shuffle(["Keeper", "Slow", "One-way"])[0]
      : mode;
  const twist = !legacy
    ? (explicitTwist ?? newRule ?? (expert ? shuffle(twists)[0] : undefined))
    : undefined;
  const maxTrials = legacy ? 5000 : 10000;
  const strictBudget = expert ? 600 : 400;
  let best: Board | undefined;
  let bestPenalty = Infinity;

  function finish(board: Board) {
    // Draw after validation so expanding the roster never changes a seed's links or roles.
    if (v2) {
      board.cast = castForSeed(seed, rosterSize);
      return board;
    }
    if (rosterSize > ids.length) {
      const roster = shuffle(Array.from({ length: rosterSize }, (_, i) => i));
      board.cast = board.cast.map((i) => roster[i]);
    }
    return board;
  }

  for (let trial = 0; trial < maxTrials; trial++) {
    if (!legacy && best && trial >= strictBudget) return finish(best);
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
    const extraCount = legacy
      ? 1 + Math.floor(random() * 4)
      : v2 && expert && mode === "Surprise" && twist === "Latecomer"
        ? 2 + Math.floor(random() * 5)
        : mode === "Classic" || (mode === "Keeper" && !expert)
          ? 2 + Math.floor(random() * 5)
          : expert && (twist === "Latecomer" || mode === "Surprise")
            ? 4 + Math.floor(random() * 6)
            : 3 + Math.floor(random() * 6);
    const edges = shuffle(tree.concat(extra.slice(0, extraCount)));
    const b: Board = { edges, cast: shuffle(ids) };
    if (avoid.includes(signature(b))) continue;
    const deg = ids.map((i) => friends(b, i).length);
    const interior = shuffle(ids.filter((i) => deg[i] >= 2));
    if (base === "Keeper" || base === "Mixed") {
      if (legacy) b.keeper = interior.pop();
      else {
        const safe = interior.filter(
          (i) => !friends(b, i).some((j) => deg[j] === 1),
        );
        const picked = safe.length ? safe[0] : interior[interior.length - 1];
        b.keeper = picked;
        const pos = interior.indexOf(picked);
        if (pos >= 0) interior.splice(pos, 1);
      }
    }
    if (base === "Slow" || base === "Mixed") b.slow = interior.pop();
    if (mode === "Surprise") {
      b.secret = shuffle(ids.filter((i) => deg[i] === 1))[0];
      if (b.secret === undefined) continue;
    }
    if (base === "One-way" || base === "Mixed") {
      const count = base === "Mixed" ? 2 : legacy ? 4 : 3;
      if (legacy) {
        for (let k = 0; k < count; k++) {
          const [a, c] = edges[k];
          edges[k] = random() < 0.5 ? [a, c, 1] : [c, a, 1];
        }
      } else {
        let placed = 0;
        for (let k = 0; k < edges.length && placed < count; k++) {
          const [a, c] = edges[k];
          if (deg[a] >= 2 && deg[c] >= 2) {
            edges[k] = random() < 0.5 ? [a, c, 1] : [c, a, 1];
            placed++;
          }
        }
        if (placed < count) continue;
      }
    }
    if (twist) {
      const free = shuffle(
        ids.filter((i) => i !== b.keeper && i !== b.slow && i !== b.secret),
      );
      const freeInterior = free.filter((i) => deg[i] >= 2);
      if (twist === "Latecomer") {
        if (v2 && b.secret !== undefined) {
          // Place Latecomer near Secret (distance 2) so exclusion zones overlap
          // without letting Latecomer shield Secret directly at distance 1.
          const dist = distancesFrom(edges, b.secret);
          const near2Interior = freeInterior.filter((i) => dist[i] === 2);
          const near2 = free.filter((i) => dist[i] === 2);
          const near3Interior = freeInterior.filter((i) => dist[i] === 3);
          b.latecomer =
            near2Interior[0] ??
            near2[0] ??
            near3Interior[0] ??
            freeInterior[0] ??
            free[0];
        } else {
          b.latecomer = freeInterior.length ? freeInterior[0] : free[0];
        }
      }
      if (twist === "Skeptic") b.skeptic = interior[0];
      if (twist === "Mag-BFF") b.bff = [free[0], free[1]];
    }
    const { issue, stats } = inspectBoard(b, difficulty, maxWins, version);
    if (!issue && stats) {
      if (legacy) return finish(b);
      const penalty = qualityPenalty(b, difficulty, mode, stats, version);
      if (penalty === 0) return finish(b);
      if (penalty < bestPenalty) {
        bestPenalty = penalty;
        best = b;
      }
    }
  }
  if (best) return finish(best);
  throw Error("No qualifying board for " + seed + " / " + mode);
}
