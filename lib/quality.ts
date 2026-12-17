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

// A source is useful only if it can reach its target without breaking a
// timing rule. A secret reached on turn 3 can still be safe in a 2-turn win.
export function coverage(b: Board, wins: Pair[]) {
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
  return {
    forced,
    greedy: guess(eligible),
    bottleneck: b.skeptic === undefined && guess(narrowest),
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
