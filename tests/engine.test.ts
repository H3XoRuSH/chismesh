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
  ids,
  names,
  simulate,
  solve,
  type Board,
  type Edge,
} from "../lib/game.ts";
import { evaluate, generate, signature, modes } from "../lib/generator.ts";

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
  ]) {
    assert.equal(restorePuzzle(damaged), undefined);
  }
});

test("saved misses remain retryable through the last unused pair", () => {
  const { board, progress } = nextPuzzle(undefined, 345);
  const eligible = ids.filter((i) => i !== board.secret);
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
  for (const k of ids)
    for (const a of ids)
      for (const c of ids)
        dist[a][c] = Math.min(dist[a][c], dist[a][k] + dist[k][c]);
  for (const a of ids)
    for (const c of ids) {
      if (a >= c || a === b.secret || c === b.secret) continue;
      const times = ids.map((i) => Math.min(dist[a][i], dist[c][i]));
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
          (b.secret === undefined || times[b.secret] > finish),
      );
    }
}

test("new games draw rules independently and keep separate story positions", (t) => {
  const draws = [5, 5, 2, 1, 5, 2];
  let index = 0;
  t.mock.method(Math, "random", () => (draws[index++] + 0.5) / modes.length);
  let current: Session | undefined;
  const priorCounts = [0, 1, 2, 2, 2, 3];
  for (const [i, modeIndex] of draws.entries()) {
    const previous: Session | undefined = current;
    current = nextPuzzle(previous, 123 + i);
    assert.equal(current.progress.mode, modes[modeIndex]);
    assert.equal(current.progress.priorSurprises, priorCounts[i]);
    assert.deepEqual(restorePuzzle(JSON.stringify(current.progress)), current);
    if (previous)
      assert.notDeepEqual(
        storyFor(previous.progress),
        storyFor(current.progress),
      );
  }
  assert.equal(index, draws.length);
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
  assert.deepEqual(restored.board, { ...generate(345, "Surprise"), cast });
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

test("endless games stay solvable across all modes, beyond a year of boards", (t) => {
  let draw = 0;
  t.mock.method(
    Math,
    "random",
    () => ((draw++ % modes.length) + 0.5) / modes.length,
  );
  let session: Session | undefined;
  const recent: string[] = [];
  const seen = new Set<number>();
  let lastCast: number[] = [];
  for (let index = 0; index < 400; index++) {
    session = nextPuzzle(session, 39817 + index);
    const { board: b, progress } = session;
    assert.equal(progress.number, index + 1);
    assert.deepEqual(progress.attempts, []);
    assert.deepEqual(progress.chosen, []);
    assert.ok(progress.editing);
    assert.ok(storyFor(progress)[0].length > 0);
    assert.equal(progress.mode, modes[index % modes.length]);
    assert.deepEqual(generate(progress.seed, progress.mode), b);
    assert.equal(evaluate(b), "");
    assert.ok(!recent.includes(signature(b)));
    recent.push(signature(b));
    if (recent.length > 3) recent.shift();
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
