import {
  canStart,
  friends,
  ids,
  solve,
  type Board,
} from "../lib/game.ts";
import {
  expertBases,
  expertCombos,
  generate,
  modes,
  twists,
  type Difficulty,
  type ExpertBase,
  type GeneratorRevision,
  type Mode,
  type Twist,
} from "../lib/generator.ts";
import { coverage, decoyTier, relevantArrows } from "../lib/quality.ts";

type Bucket = {
  label: string;
  count: number;
  failures: number;
  times: number[];
  forced: number;
  doubleForced: number;
  greedyShareSum: number;
  trivDecoy: number;
  trivKeep: number;
  keeperTotal: number;
  lowArrows: number;
  arrowTotal: number;
};

function makeBucket(label: string): Bucket {
  return {
    label,
    count: 0,
    failures: 0,
    times: [],
    forced: 0,
    doubleForced: 0,
    greedyShareSum: 0,
    trivDecoy: 0,
    trivKeep: 0,
    keeperTotal: 0,
    lowArrows: 0,
    arrowTotal: 0,
  };
}

function record(bucket: Bucket, b: Board, dt: number, expert: boolean) {
  bucket.count++;
  bucket.times.push(dt);
  const { wins, near, traps } = solve(b);
  const cov = coverage(b, wins, 2);
  if (cov.forced) bucket.forced++;
  if (cov.doubleForced) bucket.doubleForced++;
  bucket.greedyShareSum += cov.greedyShare;

  const routes = ids.map((i) => friends(b, i));
  const degree = ids.map((i) =>
    i === b.keeper || !canStart(b, i) ? 0 : routes[i].length,
  );
  const top = degree.toSorted((a, c) => c - a);
  const strongThreshold = top[1] + top[2];
  let bestTier = 0;
  for (const p of near) {
    if (!wins.every((w) => w.every((i) => !p.includes(i)))) continue;
    if (expert && degree[p[0]] + degree[p[1]] < strongThreshold) continue;
    bestTier = 4;
    break;
  }
  if (bestTier < 4) {
    for (const p of traps) {
      if (!wins.every((w) => w.every((i) => !p.includes(i)))) continue;
      if (expert && degree[p[0]] + degree[p[1]] < strongThreshold) continue;
      const tier = decoyTier(b, p, false, routes);
      if (tier > bestTier) bestTier = tier;
    }
  }
  if (bestTier <= 1) bucket.trivDecoy++;

  if (b.keeper !== undefined) {
    bucket.keeperTotal++;
    const without = solve({ ...b, keeper: undefined }).wins.filter((p) =>
      p.every((i) => canStart(b, i) && i !== b.keeper),
    );
    const same =
      without.length === wins.length &&
      without.every((p) =>
        wins.some((w) => w.includes(p[0]) && w.includes(p[1])),
      );
    if (same) bucket.trivKeep++;
  }

  const arrows = b.edges.filter((e) => e[2]).length;
  if (arrows >= 2) {
    bucket.arrowTotal++;
    if (relevantArrows(b, wins) < 2) bucket.lowArrows++;
  }
}

function pct(num: number, den: number) {
  return den ? ((num / den) * 100).toFixed(1) + "%" : "-";
}

function formatBucket(b: Bucket) {
  const sorted = b.times.toSorted((a, c) => a - c);
  const p50 = sorted[Math.floor(sorted.length * 0.5)] ?? 0;
  const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
  const max = sorted.at(-1) ?? 0;
  return [
    b.label.padEnd(20),
    ("n=" + b.count).padEnd(6),
    ("fail=" + b.failures).padEnd(7),
    ("p50=" + p50.toFixed(1) + "ms").padEnd(11),
    ("p95=" + p95.toFixed(1) + "ms").padEnd(11),
    ("max=" + max.toFixed(0) + "ms").padEnd(10),
    ("forced=" + pct(b.forced, b.count)).padEnd(13),
    ("dblF=" + pct(b.doubleForced, b.count)).padEnd(11),
    ("greedy=" + pct(b.greedyShareSum, b.count)).padEnd(13),
    ("trivDec=" + pct(b.trivDecoy, b.count)).padEnd(14),
    ("trivKeep=" + pct(b.trivKeep, b.keeperTotal)).padEnd(15),
    "lowArr=" + pct(b.lowArrows, b.arrowTotal),
  ].join(" | ");
}

function mergeBuckets(label: string, list: Bucket[]) {
  const all = makeBucket(label);
  for (const b of list) {
    all.count += b.count;
    all.failures += b.failures;
    all.times.push(...b.times);
    all.forced += b.forced;
    all.doubleForced += b.doubleForced;
    all.greedyShareSum += b.greedyShareSum;
    all.trivDecoy += b.trivDecoy;
    all.trivKeep += b.trivKeep;
    all.keeperTotal += b.keeperTotal;
    all.lowArrows += b.lowArrows;
    all.arrowTotal += b.arrowTotal;
  }
  return all;
}

function twistOf(b: Board): Twist {
  if (b.latecomer !== undefined) return "Latecomer";
  if (b.skeptic !== undefined) return "Skeptic";
  return "Mag-BFF";
}

function runVersion(version: GeneratorRevision, perVariant: number) {
  console.log(`\n=== Generator v${version} (${perVariant} boards/variant) ===`);
  const normalBuckets: Bucket[] = [];
  for (const mode of modes) {
    const bucket = makeBucket("N:" + mode);
    for (let s = 1; s <= perVariant; s++) {
      const seed = s * 7919 + 17;
      const t0 = performance.now();
      try {
        const b = generate(seed, mode as Mode, {
          difficulty: "Normal" as Difficulty,
          version,
        });
        record(bucket, b, performance.now() - t0, false);
      } catch {
        bucket.failures++;
      }
    }
    normalBuckets.push(bucket);
    console.log(formatBucket(bucket));
  }
  console.log(formatBucket(mergeBuckets("NORMAL TOTAL", normalBuckets)));

  const expertMap = new Map<string, Bucket>();
  for (const { mode, twist } of expertCombos) {
    expertMap.set(`${mode}+${twist}`, makeBucket(`E:${mode}+${twist}`));
  }

  if (version === 1) {
    // Draw enough seeds per base so each of the 3 twists gets ~perVariant boards.
    for (const base of expertBases) {
      const counts = new Map<Twist, number>(twists.map((t) => [t, 0]));
      let s = 1;
      while ([...counts.values()].some((c) => c < perVariant)) {
        const seed = s++ * 7919 + 17;
        const t0 = performance.now();
        try {
          const b = generate(seed, base as ExpertBase, {
            difficulty: "Expert",
            version: 1,
          });
          const dt = performance.now() - t0;
          const tw = twistOf(b);
          if ((counts.get(tw) ?? 0) < perVariant) {
            counts.set(tw, (counts.get(tw) ?? 0) + 1);
            record(expertMap.get(`${base}+${tw}`)!, b, dt, true);
          }
        } catch {
          expertMap.get(`${base}+Latecomer`)!.failures++;
        }
      }
    }
  } else {
    for (const { mode, twist } of expertCombos) {
      const bucket = expertMap.get(`${mode}+${twist}`)!;
      for (let s = 1; s <= perVariant; s++) {
        const seed = s * 7919 + 17;
        const t0 = performance.now();
        try {
          const b = generate(seed, mode, {
            difficulty: "Expert",
            version: 2,
            twist,
          });
          record(bucket, b, performance.now() - t0, true);
        } catch {
          bucket.failures++;
        }
      }
    }
  }

  const expertBuckets = [...expertMap.values()];
  for (const bucket of expertBuckets) console.log(formatBucket(bucket));
  console.log(formatBucket(mergeBuckets("EXPERT TOTAL", expertBuckets)));
}

const args = process.argv.slice(2);
const countIdx = args.indexOf("--count");
const perVariant = countIdx >= 0 ? Number(args[countIdx + 1]) || 60 : 60;
const compare = args.includes("--compare");
const verIdx = args.indexOf("--version");
const ver = verIdx >= 0 ? (Number(args[verIdx + 1]) as GeneratorRevision) : 2;

if (compare) {
  runVersion(1, perVariant);
  runVersion(2, perVariant);
} else {
  runVersion(ver === 1 ? 1 : 2, perVariant);
}
