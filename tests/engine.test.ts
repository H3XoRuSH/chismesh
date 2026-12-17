import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import {
  nextPuzzle,
  restorePuzzle,
  storyFor,
  type Session,
} from "../lib/session.ts";
import {
  goal,
  friends,
  canStart,
  ids,
  names,
  simulate,
  solve,
  type Board,
  type Edge,
} from "../lib/game.ts";
import {
  evaluate,
  generate,
  signature,
  modes,
  expertModes,
} from "../lib/generator.ts";

function fixture(links: string): Board {
  return {
    cast: ids.slice(0, 14),
    edges: links
      .split(" ")
      .map((e) => Array.from(e, (l) => l.charCodeAt(0) - 65) as Edge),
  };
}
const paper = fixture("AB BC CD CG DH EF EI FG FJ GH IJ JK KL LN MN");

test("paper puzzle reach and round numbers", () => {
  const stats = solve(paper);
  assert.equal(stats.wins.length, 8);
  assert.equal(stats.near.length, 16);
  assert.deepEqual(
    simulate(paper, [6, 9]).heard,
    [3, 2, 1, 2, 2, 1, 0, 1, 1, 0, 1, 2, -1, 3],
  );
  assert.deepEqual(
    simulate(paper, [6, 10]).heard,
    [3, 2, 1, 2, 2, 1, 0, 1, 2, 1, 0, 1, 3, 2],
  );
});

test("early win and simultaneous propagation", () => {
  const b = fixture("AB AC BD BE CF CG GH HI IJ JK IL KM KN");
  assert.equal(solve(b).wins.length, 9);
  const r = simulate(b, [0, 9]);
  assert.equal(r.turns, 2);
  assert.deepEqual(r.heard, [0, 1, 1, 2, 2, 2, 2, 2, 1, 0, 1, 2, 2, 2]);
});

test("special neighbors, directed edges and secret leakage", () => {
  const chain: Board = {
    cast: [0, 1, 2, 3, 4],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
    ],
  };
  assert.equal(simulate({ ...chain, keeper: 1 }, [0]).reach, 2);
  assert.deepEqual(
    simulate({ ...chain, slow: 1 }, [0]).heard,
    [0, 1, 3, -1, -1],
  );
  assert.deepEqual(
    simulate({ ...chain, slow: 0 }, [0]).heard,
    [0, 2, 3, -1, -1],
  );
  assert.equal(simulate({ ...chain, edges: [[0, 1, 1]] }, [1]).reach, 1);
  assert.equal(simulate({ ...chain, secret: 4 }, [0, 1]).won, true);
  const leaked = simulate({ ...chain, secret: 4 }, [0, 3]);
  assert.equal(leaked.leaked, true);
  assert.equal(leaked.won, false);
});

test("the Skeptic waits for two distinct sources, even across rounds", () => {
  const b: Board = {
    cast: [0, 1, 2, 3, 4],
    edges: [
      [0, 2],
      [1, 3],
      [3, 2],
      [2, 4],
    ],
    skeptic: 2,
  };
  const staggered = simulate(b, [0, 1]);
  assert.equal(staggered.firstReport, 1);
  assert.deepEqual(staggered.heard, [0, 0, 2, 1, 3]);
  assert.ok(staggered.won);
  assert.deepEqual(simulate(b, [0, 3]).heard, [0, 1, 1, 0, 2]);
  assert.deepEqual(
    simulate({ ...b, edges: [...b.edges, [0, 2]] }, [0]).heard,
    [0, -1, -1, -1, -1],
  );
  assert.ok(!canStart(b, 2));
});

test("timing can invalidate an otherwise complete spread", () => {
  const b: Board = {
    cast: [0, 1, 2, 3, 4],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
    ],
  };
  const late = { ...b, latecomer: 4 };
  assert.ok(!canStart(late, 4));
  assert.ok(simulate(late, [0, 1]).won);
  const early = simulate(late, [0, 2]);
  assert.ok(early.early && !early.won && early.reach === 5);
  const pals: Board = { ...b, bff: [1, 3] };
  assert.ok(simulate(pals, [0, 4]).won);
  assert.ok(simulate(pals, [1, 3]).won);
  const apart = simulate(pals, [0, 1]);
  assert.ok(apart.apart && !apart.won && apart.reach === 5);
});

test("save restores the same board and refuses corrupted or impossible histories", () => {
  const current = nextPuzzle(undefined, 345);
  const win = solve(current.board).wins[0];
  const stamp = {
    ...current.progress,
    chosen: win,
    attempts: [win],
    editing: false,
  };
  assert.deepEqual(restorePuzzle(JSON.stringify(stamp)), {
    board: current.board,
    progress: stamp,
  });
  for (const damaged of [
    null,
    "",
    "{",
    "null",
    JSON.stringify({ ...stamp, editing: true }),
    JSON.stringify({ ...stamp, attempts: [win, win] }),
    JSON.stringify({ ...stamp, chosen: [20] }),
    JSON.stringify({ ...stamp, difficulty: "Bad" }),
  ]) {
    assert.equal(restorePuzzle(damaged), undefined);
  }
});

test("saved misses remain retryable through the last unused pair", () => {
  const { board, progress } = nextPuzzle(undefined, 345);
  const eligible = ids.filter((i) => canStart(board, i));
  const misses = eligible.flatMap((i) =>
    eligible
      .filter((j) => i < j && !simulate(board, [i, j]).won)
      .map((j) => [i, j]),
  );
  for (const attempts of [misses.slice(0, 3), misses]) {
    for (const editing of [false, true]) {
      const save = { ...progress, attempts, editing, chosen: attempts.at(-1) };
      assert.deepEqual(restorePuzzle(JSON.stringify(save))?.progress, save);
    }
  }
  const reversed = misses[0].toReversed();
  assert.equal(
    restorePuzzle(
      JSON.stringify({ ...progress, attempts: [...misses, reversed] }),
    ),
    undefined,
  );
});

// Independent all-pairs distance check. Edge cost depends on the sender.
function verifyDistances(b: Board) {
  const dist = ids.map((i) => ids.map((j) => (i === j ? 0 : Infinity)));
  for (const [a, c, one] of b.edges) {
    if (a !== b.keeper) dist[a][c] = a === b.slow ? 2 : 1;
    if (!one && c !== b.keeper) dist[c][a] = c === b.slow ? 2 : 1;
  }
  // Compute paths that do not depend on the Skeptic's own confirmation.
  for (const k of ids) {
    if (k === b.skeptic) continue;
    for (const a of ids)
      for (const c of ids)
        dist[a][c] = Math.min(dist[a][c], dist[a][k] + dist[k][c]);
  }
  for (const a of ids)
    for (const c of ids) {
      if (a >= c || !canStart(b, a) || !canStart(b, c)) continue;
      const times = ids.map((i) => Math.min(dist[a][i], dist[c][i]));
      if (b.skeptic !== undefined) {
        const s = b.skeptic;
        const arrivals = ids
          .filter((i) => i !== b.keeper && friends(b, i).includes(s))
          .map((i) => times[i] + (i === b.slow ? 2 : 1))
          .sort((x, y) => x - y);
        const confirmed = arrivals[1] ?? Infinity;
        times[s] = confirmed;
        for (const i of ids)
          times[i] = Math.min(times[i], confirmed + dist[s][i]);
      }
      const finish = Math.min(
        3,
        Math.max(...times.filter((_, i) => i !== b.secret)),
      );
      const r = simulate(b, [a, c]);
      assert.equal(r.turns, finish);
      assert.deepEqual(
        r.heard,
        times.map((t) => (t > finish ? -1 : t)),
      );
      assert.equal(
        r.won,
        r.reach === goal(b) &&
          (b.secret === undefined || times[b.secret] > finish) &&
          (b.latecomer === undefined || times[b.latecomer] === 3) &&
          (!b.bff || times[b.bff[0]] === times[b.bff[1]]),
      );
    }
}

test("new games avoid back-to-back repeats and keep separate story positions", (t) => {
  const sequence = [
    "Surprise",
    "Slow",
    "Surprise",
    "Keeper",
    "Surprise",
    "One-way",
  ] as const;
  let index = 0;
  let previousMode: string | undefined;
  t.mock.method(Math, "random", () => {
    const pool = previousMode
      ? modes.filter((m) => m !== previousMode)
      : modes;
    const target = sequence[index++];
    return (pool.indexOf(target) + 0.5) / pool.length;
  });
  let current: Session | undefined;
  const priorCounts = [0, 1, 1, 2, 2, 3];
  for (const [i, target] of sequence.entries()) {
    const previous: Session | undefined = current;
    previousMode = previous?.progress.mode;
    current = nextPuzzle(previous, 123 + i);
    assert.equal(current.progress.mode, target);
    assert.equal(current.progress.priorSurprises, priorCounts[i]);
    assert.deepEqual(restorePuzzle(JSON.stringify(current.progress)), current);
    if (previous) {
      assert.notEqual(current.progress.mode, previous.progress.mode);
      assert.notDeepEqual(
        storyFor(previous.progress),
        storyFor(current.progress),
      );
    }
  }
  assert.equal(index, sequence.length);
});

test("each neighbor has a distinct name and bundled portrait", () => {
  assert.equal(names.length, 32);
  assert.equal(new Set(names).size, names.length);
  const art = names.map((name) =>
    readFileSync(
      new URL(
        "../public/fluent/" + name.toLowerCase() + ".svg",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  assert.equal(new Set(art).size, names.length);
});

test("older saves keep their original mode, rumor and cast", () => {
  const legacy = {
    number: 12,
    seed: 345,
    storyOffset: 23,
    attempts: [],
    chosen: [],
    recent: [],
    editing: true,
  };
  const restored = restorePuzzle(JSON.stringify(legacy))!;
  assert.equal(restored.progress.mode, "Surprise");
  assert.equal(restored.progress.priorSurprises, 1);
  const cast = [4, 10, 14, 9, 2, 11, 0, 3, 6, 12, 7, 8, 1, 15, 5, 13];
  assert.deepEqual(restored.board, {
    ...generate(345, "Surprise", { difficulty: "Legacy" }),
    cast,
  });
  assert.equal(restored.board.secret, 12);
  assert.deepEqual(restored.board.edges[0], [5, 10]);
  assert.equal(
    restorePuzzle(JSON.stringify({ ...legacy, rosterSize: names.length + 1 })),
    undefined,
  );
  const next = nextPuzzle(restored, 346);
  assert.ok(next.board.cast.filter((id) => !cast.includes(id)).length >= 6);
  assert.deepEqual(restorePuzzle(JSON.stringify(next.progress)), next);
  assert.equal(
    restorePuzzle(
      JSON.stringify({ ...legacy, mode: "bad", priorSurprises: 1 }),
    ),
    undefined,
  );
});

function checkQuality(b: Board, expert: boolean) {
  const { wins, near, traps } = solve(b);
  assert.ok(wins.length >= 1 && wins.length <= (expert ? 1 : 2));
  assert.ok(
    b.keeper === undefined || wins.every((w) => !w.includes(b.keeper!)),
  );
  const degree = ids.map((i) =>
    i === b.keeper || !canStart(b, i) ? 0 : friends(b, i).length,
  );
  const top = degree.toSorted((a, c) => c - a);
  const decoys = [...near, ...traps].filter((pair) =>
    wins.every((w) => w.every((i) => !pair.includes(i))),
  );
  assert.ok(decoys.length > 0);
  if (expert)
    assert.ok(
      decoys.some(([a, c]) => degree[a] + degree[c] >= top[1] + top[2]),
    );
  const senders = ids.filter(
    (i) => i !== b.secret && i !== b.keeper && i !== b.latecomer,
  );
  for (const i of ids) {
    if (i === b.secret) continue;
    const sources = senders.filter((j) => friends(b, j).includes(i));
    assert.ok(sources.length >= (i === b.skeptic ? 2 : 1));
  }
  for (const role of [
    "keeper",
    "slow",
    "secret",
    "latecomer",
    "skeptic",
    "bff",
  ] as const) {
    if (b[role] === undefined) continue;
    const without = solve({ ...b, [role]: undefined }).wins.filter((p) =>
      p.every((i) => canStart(b, i)),
    );
    assert.notDeepEqual(without, wins);
  }
}

test("Expert combines balanced rules with one solution and a strong disjoint decoy", (t) => {
  let draw = 0;
  let previousMode: string | undefined;
  t.mock.method(Math, "random", () => {
    const pool = previousMode
      ? expertModes.filter((m) => m !== previousMode)
      : expertModes;
    const target = expertModes[draw++ % expertModes.length];
    return (pool.indexOf(target) + 0.5) / pool.length;
  });
  let session: Session | undefined;
  const twistCounts = { latecomer: 0, skeptic: 0, bff: 0 };
  for (let i = 0; i < 42; i++) {
    previousMode = session?.progress.mode;
    session = nextPuzzle(session, 5432 + i, i === 0 ? "Expert" : undefined);
    const { board, progress } = session;
    assert.equal(progress.mode, expertModes[i % expertModes.length]);
    assert.equal(progress.difficulty, "Expert");
    if (previousMode) assert.notEqual(progress.mode, previousMode);
    assert.ok(
      board.keeper !== undefined ||
        board.slow !== undefined ||
        board.secret !== undefined ||
        board.edges.some((e) => e[2]),
    );
    assert.ok(
      board.latecomer !== undefined || board.skeptic !== undefined || board.bff,
    );
    if (board.latecomer !== undefined) twistCounts.latecomer++;
    if (board.skeptic !== undefined) twistCounts.skeptic++;
    if (board.bff) twistCounts.bff++;
    checkQuality(board, true);
    verifyDistances(board);
    assert.deepEqual(restorePuzzle(JSON.stringify(progress)), session);
  }
  assert.ok(
    twistCounts.latecomer >= 8 &&
      twistCounts.skeptic >= 8 &&
      twistCounts.bff >= 8,
  );
});

test("endless games stay solvable across all modes, beyond a year of boards", (t) => {
  let draw = 0;
  let previousMode: string | undefined;
  t.mock.method(Math, "random", () => {
    const pool = previousMode
      ? modes.filter((m) => m !== previousMode)
      : modes;
    const target = modes[draw++ % modes.length];
    return (pool.indexOf(target) + 0.5) / pool.length;
  });
  let session: Session | undefined;
  const recent: string[] = [];
  const seen = new Set<number>();
  let lastCast: number[] = [];
  for (let index = 0; index < 400; index++) {
    previousMode = session?.progress.mode;
    session = nextPuzzle(session, 39817 + index);
    const { board: b, progress } = session;
    assert.equal(progress.number, index + 1);
    assert.deepEqual(progress.attempts, []);
    assert.deepEqual(progress.chosen, []);
    assert.ok(progress.editing);
    assert.ok(storyFor(progress)[0].length > 0);
    assert.equal(progress.mode, modes[index % modes.length]);
    if (previousMode) assert.notEqual(progress.mode, previousMode);
    assert.deepEqual(generate(progress.seed, progress.mode), b);
    assert.equal(evaluate(b), "");
    checkQuality(b, false);
    assert.ok(!recent.includes(signature(b)));
    recent.push(signature(b));
    if (recent.length > 5) recent.shift();
    assert.equal(b.cast.length, 16);
    assert.equal(new Set(b.cast).size, 16);
    assert.ok(b.cast.filter((id) => !lastCast.includes(id)).length >= 6);
    for (const id of b.cast) {
      assert.ok(names[id]);
      seen.add(id);
    }
    lastCast = b.cast;
    const midpoints = new Set<string>();
    for (const [a, c] of b.edges) {
      assert.notEqual(a, c);
      assert.ok(
        Math.abs((a % 4) - (c % 4)) <= 1 && Math.abs((a >> 2) - (c >> 2)) <= 1,
      );
      const point = (a % 4) + (c % 4) + "," + ((a >> 2) + (c >> 2));
      assert.ok(!midpoints.has(point));
      midpoints.add(point);
    }
    verifyDistances(b);
  }
  assert.equal(seen.size, names.length);
});
