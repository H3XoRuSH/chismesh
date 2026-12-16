import {
  ids,
  names,
  samePair,
  simulate,
  type Board,
  type Pair,
} from "./game.ts";
import { generate, modes, signature, type Mode } from "./generator.ts";
import { rumors, surprises } from "./rumors.ts";

export const saveKey = "chismis-endless-v1";
export type Progress = {
  number: number;
  seed: number;
  rosterSize?: number;
  mode: Mode;
  priorSurprises: number;
  recent: string[];
  storyOffset: number;
  attempts: Pair[];
  chosen: number[];
  editing: boolean;
};
export type Session = { progress: Progress; board: Board };

export function storyFor({
  mode,
  number,
  storyOffset,
  priorSurprises,
}: Progress) {
  const regular = number - 1 - priorSurprises;
  return mode === "Surprise"
    ? surprises[(storyOffset + priorSurprises) % surprises.length]
    : rumors[(storyOffset + regular) % rumors.length];
}

export function nextPuzzle(
  previous?: Session,
  seed = crypto.getRandomValues(new Uint32Array(1))[0],
): Session {
  const number = previous ? previous.progress.number + 1 : 1;
  const recent = previous
    ? [...previous.progress.recent, signature(previous.board)].slice(-3)
    : [];
  const mode = modes[Math.floor(Math.random() * modes.length)];
  const priorSurprises = previous
    ? previous.progress.priorSurprises +
      Number(previous.progress.mode === "Surprise")
    : 0;
  // Keep the seed self-contained so the workbench can reproduce a board.
  let board = generate(seed, mode);
  const lastCast = new Set(previous?.board.cast);
  while (
    recent.includes(signature(board)) ||
    board.cast.filter((id) => !lastCast.has(id)).length < 6
  ) {
    seed = (seed + 1) >>> 0;
    board = generate(seed, mode);
  }
  return {
    board,
    progress: {
      number,
      seed,
      rosterSize: names.length,
      mode,
      priorSurprises,
      recent,
      storyOffset: previous?.progress.storyOffset ?? seed,
      attempts: [],
      chosen: [],
      editing: true,
    },
  };
}

// Only a small save record is needed. The mode and seed recreate the exact same map.
export function restorePuzzle(raw: string | null): Session | undefined {
  if (!raw) return;
  try {
    const p: Progress = JSON.parse(raw);
    const uint = (n: number) =>
      Number.isInteger(n) && n >= 0 && n <= 0xffffffff;
    if (
      !p ||
      !Number.isSafeInteger(p.number) ||
      p.number < 1 ||
      !uint(p.seed) ||
      !uint(p.storyOffset) ||
      !Array.isArray(p.recent) ||
      p.recent.length > 3 ||
      !p.recent.every((s) => typeof s === "string" && /^[1-8]{16}$/.test(s)) ||
      !Array.isArray(p.attempts) ||
      typeof p.editing !== "boolean"
    )
      return;
    // Earlier saves used a fixed six-puzzle rotation. Keep that board intact.
    if (p.mode === undefined && p.priorSurprises === undefined) {
      const legacy = [
        "Classic",
        "Keeper",
        "Slow",
        "One-way",
        "Mixed",
        "Surprise",
      ] as const;
      const prior = p.number - 1;
      p.mode = legacy[prior % legacy.length];
      p.priorSurprises = Math.floor(prior / legacy.length);
    }
    if (
      !modes.includes(p.mode) ||
      !Number.isSafeInteger(p.priorSurprises) ||
      p.priorSurprises < 0 ||
      p.priorSurprises >= p.number
    )
      return;
    // Saves from before cast rotation always used the first 16 neighbors.
    const rosterSize = p.rosterSize === undefined ? ids.length : p.rosterSize;
    if (
      !Number.isInteger(rosterSize) ||
      rosterSize < ids.length ||
      rosterSize > names.length
    )
      return;
    const board = generate(p.seed, p.mode, 3, [], rosterSize);
    const valid = (picks: number[]) =>
      Array.isArray(picks) &&
      picks.length <= 2 &&
      new Set(picks).size === picks.length &&
      picks.every((i) => ids.includes(i) && i !== board.secret);
    if (!valid(p.chosen)) return;
    let won = false;
    for (const [i, pair] of p.attempts.entries()) {
      if (
        won ||
        !valid(pair) ||
        pair.length !== 2 ||
        p.attempts.slice(0, i).some((prev) => samePair(prev, pair))
      )
        return;
      won = simulate(board, pair).won;
    }
    if (p.editing ? won : !p.attempts.length) return;
    return { board, progress: p };
  } catch {
    return;
  }
}
