import {
  canStart,
  friends,
  ids,
  samePair,
  simulate,
  solve,
  type Board,
  type Edge,
  type Pair,
} from "./game.ts";

export type CoverageResult = {
  forced: boolean;
  forcedCount: number;
  doubleForced: boolean;
  greedy: boolean;
  greedyShare: number;
  bottleneck: boolean;
  bottleneckShare: number;
};

// Score a single decoy pair by how deceptive its failure is:
// 4 = missed 1 neighbor, 3 = failed timing/secret in round 3, 2 = round 2,
// 1 = obvious round-1 failure, 0 = guaranteed failure at selection (single BFF).
export function decoyTier(
  b: Board,
  pair: Pair,
  isNear: boolean,
  routes?: number[][],
): 0 | 1 | 2 | 3 | 4 {
  if (isNear) return 4;
  if (b.bff && b.bff.includes(pair[0]) !== b.bff.includes(pair[1])) return 0;
  const r = simulate(b, pair, routes);
  let worst = 3;
  if (r.leaked && b.secret !== undefined) {
    const t = r.heard[b.secret];
    if (t <= 1) worst = Math.min(worst, 1);
    else if (t === 2) worst = Math.min(worst, 2);
  }
  if (r.early && b.latecomer !== undefined) {
    const t = r.heard[b.latecomer];
    if (t <= 1) worst = Math.min(worst, 1);
    else if (t === 2) worst = Math.min(worst, 2);
  }
  if (r.apart && b.bff) {
    const h0 = r.heard[b.bff[0]];
    const h1 = r.heard[b.bff[1]];
    if (h0 === 0 || h1 === 0) return 0;
    // The mismatch is detectable as soon as the earlier friend hears it without the other.
    const earliest = h0 < 0 ? h1 : h1 < 0 ? h0 : Math.min(h0, h1);
    if (earliest <= 1) worst = Math.min(worst, 1);
    else if (earliest === 2) worst = Math.min(worst, 2);
  }
  return worst as 0 | 1 | 2 | 3 | 4;
}

// A source is useful only if it can reach its target without breaking a
// timing rule. A secret reached on turn 3 can still be safe in a 2-turn win.
export function coverage(
  b: Board,
  wins: Pair[],
  version: 1 | 2 = 1,
): CoverageResult {
  const routes = ids.map((i) => friends(b, i));
  const single = ids.map((i) => simulate(b, [i], routes));
  const early = wins.filter((pair) => simulate(b, pair, routes).turns < 3);
  const eligible = ids.filter(
    (i) =>
      canStart(b, i) &&
      i !== b.keeper &&
      !b.bff?.includes(i) &&
      !single[i].early &&
      (!single[i].leaked || early.some((pair) => pair.includes(i))),
  );
  const targets = ids.filter((i) => i !== b.secret);

  if (version === 1) {
    const sources = targets.map((v) =>
      eligible.filter((i) => single[i].heard[v] >= 0),
    );
    const narrowest = sources.reduce((a, c) => (a.length <= c.length ? a : c));
    // A Skeptic can open a path only when BOTH waves converge. The union
    // of individual spreads cannot prove that a starter is forced there.
    const forced = b.skeptic === undefined && narrowest.length < 2;
    function guess(pool: number[]) {
      if (!pool.length) return false;
      const a = pool.reduce((x, y) =>
        single[x].reach >= single[y].reach ? x : y,
      );
      const gain = (j: number) =>
        single[a].missed.filter((v) => single[j].heard[v] >= 0).length;
      const others = eligible.filter((j) => j !== a);
      if (!others.length) return false;
      const c = others.reduce((x, y) => {
        const gx = gain(x),
          gy = gain(y);
        return gx > gy || (gx === gy && single[x].reach >= single[y].reach)
          ? x
          : y;
      });
      return wins.some((p) => samePair(p, [a, c]));
    }
    const greedy = guess(eligible);
    const bottleneck = b.skeptic === undefined && guess(narrowest);
    return {
      forced,
      forcedCount: forced ? 1 : 0,
      doubleForced: false,
      greedy,
      greedyShare: greedy ? 1 : 0,
      bottleneck,
      bottleneckShare: bottleneck ? 1 : 0,
    };
  }

  // v2: proportional win-share across all tied greedy choices, plus pair-aware
  // Skeptic analysis so forced/bottleneck checks remain exact without false positives.
  function guessShare(pool: number[]) {
    if (!pool.length) return 0;
    let maxR = -1;
    for (const x of pool) if (single[x].reach > maxR) maxR = single[x].reach;
    const topA = pool.filter((x) => single[x].reach === maxR);
    let totalProb = 0;
    for (const a of topA) {
      const others = eligible.filter((j) => j !== a);
      if (!others.length) continue;
      let maxG = -1;
      const gains = others.map((j) => {
        const g = single[a].missed.filter(
          (v) => single[j].heard[v] >= 0,
        ).length;
        if (g > maxG) maxG = g;
        return g;
      });
      let maxR2 = -1;
      for (let k = 0; k < others.length; k++) {
        if (gains[k] === maxG && single[others[k]].reach > maxR2)
          maxR2 = single[others[k]].reach;
      }
      const topC = others.filter(
        (j, k) => gains[k] === maxG && single[j].reach === maxR2,
      );
      const winCount = topC.filter((c) =>
        wins.some((p) => samePair(p, [a, c])),
      ).length;
      totalProb += winCount / topC.length;
    }
    return totalProb / topA.length;
  }

  const greedyShare = guessShare(eligible);

  if (b.skeptic === undefined) {
    const sources = targets.map((v) =>
      eligible.filter((i) => single[i].heard[v] >= 0),
    );
    let minLen = Infinity;
    const forcedStarters = new Set<number>();
    let unreached = false;
    for (const s of sources) {
      if (s.length < minLen) minLen = s.length;
      if (s.length === 0) unreached = true;
      else if (s.length === 1) forcedStarters.add(s[0]);
    }
    const forcedCount = unreached ? 2 : Math.min(2, forcedStarters.size);
    const forced = forcedCount > 0;
    const narrowPools = sources.filter((s) => s.length === minLen);
    const bottleneckShare =
      narrowPools.reduce((sum, pool) => sum + guessShare(pool), 0) /
      narrowPools.length;
    return {
      forced,
      forcedCount,
      doubleForced: forcedCount >= 2,
      greedy: greedyShare > 0,
      greedyShare,
      bottleneck: bottleneckShare > 0,
      bottleneckShare,
    };
  }

  // Pair-aware Skeptic coverage: evaluate all eligible pairs that do not
  // immediately violate secret/latecomer rules, then check whether any target
  // forces a specific starter (present in every reaching pair) or bottlenecks.
  const validPairs: { pair: Pair; heard: number[] }[] = [];
  for (let idx = 0; idx < eligible.length; idx++) {
    for (let jdx = idx + 1; jdx < eligible.length; jdx++) {
      const pair: Pair = [eligible[idx], eligible[jdx]];
      const r = simulate(b, pair, routes);
      if (!r.leaked && !r.early) validPairs.push({ pair, heard: r.heard });
    }
  }
  const forcedStarters = new Set<number>();
  let unreached = false;
  let minPairCount = Infinity;
  const targetPools: { count: number; pool: number[] }[] = [];
  for (const v of targets) {
    const reaching = validPairs.filter((p) => p.heard[v] >= 0);
    if (!reaching.length) {
      unreached = true;
      continue;
    }
    const counts = new Map<number, number>();
    for (const { pair } of reaching) {
      counts.set(pair[0], (counts.get(pair[0]) ?? 0) + 1);
      counts.set(pair[1], (counts.get(pair[1]) ?? 0) + 1);
    }
    for (const [id, c] of counts.entries()) {
      if (c === reaching.length) forcedStarters.add(id);
    }
    if (reaching.length < minPairCount) minPairCount = reaching.length;
    const maxAppear = Math.max(...counts.values());
    const pool = [...counts.entries()]
      .filter(([, c]) => c === maxAppear)
      .map(([id]) => id);
    targetPools.push({ count: reaching.length, pool });
  }
  const forcedCount = unreached ? 2 : Math.min(2, forcedStarters.size);
  const narrowestPools = targetPools
    .filter((t) => t.count === minPairCount)
    .map((t) => t.pool);
  const bottleneckShare = narrowestPools.length
    ? narrowestPools.reduce((sum, pool) => sum + guessShare(pool), 0) /
      narrowestPools.length
    : 0;

  return {
    forced: forcedCount > 0,
    forcedCount,
    doubleForced: forcedCount >= 2,
    greedy: greedyShare > 0,
    greedyShare,
    bottleneck: bottleneckShare > 0,
    bottleneckShare,
  };
}

// Count one-way arrows that individually change the legal winning pairs.
export function relevantArrows(b: Board, wins: Pair[]) {
  let count = 0;
  for (let idx = 0; idx < b.edges.length; idx++) {
    if (!b.edges[idx][2]) continue;
    const edges = b.edges.map((e, k) =>
      k === idx ? ([e[0], e[1]] as Edge) : e,
    );
    const alternatives = solve({ ...b, edges }).wins.filter((pair) =>
      pair.every((i) => canStart(b, i)),
    );
    if (
      alternatives.length !== wins.length ||
      alternatives.some((pair) => !wins.some((w) => samePair(w, pair)))
    )
      count++;
  }
  return count;
}

// Count friendships whose removal would split the map, ignoring arrows.
export function bridgeCount(b: Board) {
  const adjacent = ids.map(() => [] as number[]);
  for (const [a,c] of b.edges) {
    adjacent[a].push(c);
    adjacent[c].push(a);
  }
  let clock = 0, bridges = 0;
  const order = ids.map(() => 0);
  function visit(i:number, parent:number) {
    let low = order[i] = ++clock;
    for (const j of adjacent[i]) {
      if (j === parent) continue;
      if (order[j]) low = Math.min(low, order[j]);
      else {
        const child = visit(j,i);
        if (child > order[i]) bridges++;
        low = Math.min(low, child);
      }
    }
    return low;
  }
  visit(0,-1);
  return bridges;
}
