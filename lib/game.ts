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
  // Compute the outgoing links once when checking all possible starting pairs.
  const routes = b.cast.map((_, i) => friends(b, i));
  const wins: Pair[] = [],
    near: Pair[] = [],
    traps: Pair[] = [],
    singles: number[] = [];
  for (let i = 0; i < b.cast.length; i++) {
    if (!canStart(b, i)) continue;
    if (simulate(b, [i], routes).won) singles.push(i);
    for (let j = i + 1; j < b.cast.length; j++) {
      if (!canStart(b, j)) continue;
      const r = simulate(b, [i, j], routes);
      if (r.won) wins.push([i, j]);
      else if (!r.missed.length && (r.leaked || r.early || r.apart))
        traps.push([i, j]);
      else if (!r.leaked && !r.early && !r.apart && r.missed.length === 1)
        near.push([i, j]);
    }
  }
  const close = near.some((p) =>
    wins.some((w) => w.some((i) => p.includes(i))),
  );
  return { wins, near, traps, singles, close };
}
