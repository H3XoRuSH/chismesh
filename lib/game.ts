export type Edge = [number, number, 1?]; // A third value makes the edge one-way.
export type Board = {
  edges: Edge[];
  cast: number[];
  keeper?: number;
  slow?: number;
  secret?: number;
  latecomer?: number;
  skeptic?: number;
  bff?: Pair;
};
export type Pair = [number, number];

export const names = [
  "Tala",
  "Isko",
  "Liza",
  "Jun",
  "Nena",
  "Kiko",
  "Toto",
  "Dong",
  "Aya",
  "Jomar",
  "Enzo",
  "Tess",
  "Amira",
  "Maya",
  "Cora",
  "Berto",
  "Bituin",
  "Bong",
  "Laya",
  "Dado",
  "Pilar",
  "Chito",
  "Inday",
  "Kidlat",
  "Diwa",
  "Andoy",
  "Sinta",
  "Omar",
  "Baby",
  "Iking",
  "Leni",
  "Pido",
];
// Positions on the 4 × 4 map are independent of the size of the cast.
export const ids = Array.from({ length: 16 }, (_, i) => i);
export const nameOf = (b: Board, i: number) => names[b.cast[i]];
export const goal = (b: Board) =>
  b.cast.length - Number(b.secret !== undefined);
export const samePair = (a: Pair, b: Pair) =>
  a.includes(b[0]) && a.includes(b[1]);
export const canStart = (b: Board, i: number) =>
  i !== b.secret && i !== b.latecomer && i !== b.skeptic;

export function friends(b: Board, from: number) {
  const contacts: number[] = [];
  for (const [a, c, one] of b.edges) {
    if (a === from) contacts.push(c);
    else if (!one && c === from) contacts.push(a);
  }
  return contacts;
}

// Each wave reads only the previous rounds. Slow listeners wait an extra round,
// including when chosen as starters. A keeper can hear but never forwards.
export function simulate(b: Board, picks: number[], routes?: number[][]) {
  const heard: number[] = Array(b.cast.length).fill(-1);
  for (const i of picks) heard[i] = 0;
  // Each sender speaks once. Remember the first source across rounds.
  let firstSource = -1;
  let firstReport = -1;
  let turns = 0;
  const complete = () => heard.every((t, i) => i === b.secret || t >= 0);
  while (turns < 3 && !complete()) {
    turns++;
    heard.forEach((t, i) => {
      if (t < 0 || i === b.keeper || t + (i === b.slow ? 2 : 1) !== turns)
        return;
      for (const j of routes?.[i] ?? friends(b, i)) {
        if (heard[j] >= 0) continue;
        if (j === b.skeptic) {
          if (firstSource < 0) {
            firstSource = i;
            firstReport = turns;
          }
          if (i === firstSource) continue;
        }
        heard[j] = turns;
      }
    });
  }
  const leaked = b.secret !== undefined && heard[b.secret] >= 0;
  const missed: number[] = [];
  for (let i = 0; i < heard.length; i++)
    if (heard[i] < 0 && i !== b.secret) missed.push(i);
  const early =
    b.latecomer !== undefined &&
    heard[b.latecomer] >= 0 &&
    heard[b.latecomer] < 3;
  const apart = !!b.bff && heard[b.bff[0]] !== heard[b.bff[1]];
  return {
    heard,
    turns,
    leaked,
    firstReport,
    early,
    apart,
    missed,
    reach: goal(b) - missed.length,
    won:
      !leaked &&
      !early &&
      !apart &&
      !missed.length &&
      picks.every((i) => canStart(b, i)),
  };
}

export type Result = ReturnType<typeof simulate>;

export function solve(b: Board) {
  const n = b.cast.length;
  // Compute outgoing links once; deduplicate per sender for Skeptic checks.
  const routes = b.cast.map((_, i) => friends(b, i));
  const keeper = b.keeper;
  const slow = b.slow;
  const secret = b.secret;
  const latecomer = b.latecomer;
  const skeptic = b.skeptic;
  const bff = b.bff;

  const can = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (canStart(b, i)) can[i] = 1;

  // Shortest arrival times (clamped at 4 = unreachable within 3 rounds) without
  // routing through the Skeptic as an intermediate sender.
  const dist = new Uint8Array(n * n);
  dist.fill(4);
  for (let a = 0; a < n; a++) {
    if (!can[a] && a !== skeptic) continue;
    const base = a * n;
    dist[base + a] = 0;
    if (a !== keeper) {
      const nt0 = a === slow ? 2 : 1;
      for (const v of routes[a]) if (nt0 < dist[base + v]) dist[base + v] = nt0;
    }
    for (let u = 0; u < n; u++) {
      if (dist[base + u] !== 1 || u === keeper || u === skeptic) continue;
      const nt1 = u === slow ? 3 : 2;
      for (const v of routes[u]) if (nt1 < dist[base + v]) dist[base + v] = nt1;
    }
    for (let u = 0; u < n; u++) {
      if (dist[base + u] !== 2 || u === keeper || u === skeptic || u === slow)
        continue;
      for (const v of routes[u]) if (3 < dist[base + v]) dist[base + v] = 3;
    }
  }

  const skepticSenders: number[] = [];
  if (skeptic !== undefined) {
    for (let u = 0; u < n; u++) {
      if (u !== keeper && routes[u].includes(skeptic)) skepticSenders.push(u);
    }
  }
  const sBase = skeptic !== undefined ? skeptic * n : 0;

  const wins: Pair[] = [],
    near: Pair[] = [],
    traps: Pair[] = [],
    singles: number[] = [];
  const times = new Uint8Array(n);

  function evalPair(a: number, c: number) {
    const aBase = a * n;
    const cBase = c * n;
    for (let v = 0; v < n; v++) {
      const da = dist[aBase + v];
      const dc = dist[cBase + v];
      times[v] = da < dc ? da : dc;
    }
    if (skeptic !== undefined) {
      let m1 = 4,
        m2 = 4;
      for (let idx = 0; idx < skepticSenders.length; idx++) {
        const u = skepticSenders[idx];
        const t = times[u];
        if (t >= 3) continue;
        const arr = t + (u === slow ? 2 : 1);
        if (arr < m1) {
          m2 = m1;
          m1 = arr;
        } else if (arr < m2) {
          m2 = arr;
        }
      }
      times[skeptic] = m2;
      if (m2 < 3) {
        for (let v = 0; v < n; v++) {
          const via = m2 + dist[sBase + v];
          if (via < times[v]) times[v] = via;
        }
      }
    }
    let missed = 0;
    let maxReq = 0;
    for (let v = 0; v < n; v++) {
      if (v === secret) continue;
      const t = times[v];
      if (t > 3) missed++;
      else if (t > maxReq) maxReq = t;
    }
    const finish = missed > 0 ? 3 : maxReq;
    const leaked = secret !== undefined && times[secret] <= finish;
    const early =
      latecomer !== undefined &&
      times[latecomer] <= finish &&
      times[latecomer] < 3;
    let apart = false;
    if (bff) {
      const h0 = times[bff[0]] <= finish ? times[bff[0]] : -1;
      const h1 = times[bff[1]] <= finish ? times[bff[1]] : -1;
      apart = h0 !== h1;
    }
    return { missed, leaked, early, apart };
  }

  for (let i = 0; i < n; i++) {
    if (!can[i]) continue;
    const s = evalPair(i, i);
    if (!s.missed && !s.leaked && !s.early && !s.apart) singles.push(i);
    for (let j = i + 1; j < n; j++) {
      if (!can[j]) continue;
      const r = evalPair(i, j);
      if (!r.missed && !r.leaked && !r.early && !r.apart) wins.push([i, j]);
      else if (!r.missed && (r.leaked || r.early || r.apart))
        traps.push([i, j]);
      else if (!r.leaked && !r.early && !r.apart && r.missed === 1)
        near.push([i, j]);
    }
  }
  const close = near.some((p) =>
    wins.some((w) => w.some((i) => p.includes(i))),
  );
  return { wins, near, traps, singles, close };
}
