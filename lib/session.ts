import {
  ids,
  canStart,
  names,
  samePair,
  simulate,
  type Board,
  type Pair,
} from "./game.ts";
import {
  castForSeed,
  currentVersion,
  expertBases,
  expertCombos,
  expertModes,
  generate,
  legacyModes,
  modes,
  signature,
  twists,
  type Difficulty,
  type ExpertBase,
  type GeneratorRevision,
  type Mode,
  type Twist,
} from "./generator.ts";
import { rumors, surprises } from "./rumors.ts";

export const saveKey = "chismis-endless-v1";
export const streakKey = "chismis-streak-v1";
export type Streaks = Record<Difficulty, number>;
export const emptyStreaks: Streaks = { Normal: 0, Expert: 0 };

export function restoreStreaks(raw: string | null): Streaks {
  if (!raw) return { ...emptyStreaks };
  try {
    const data = JSON.parse(raw);
    const valid = (n: unknown) =>
      typeof n === "number" && Number.isSafeInteger(n) && n >= 0 ? n : 0;
    return {
      Normal: valid(data?.Normal),
      Expert: valid(data?.Expert),
    };
  } catch {
    return { ...emptyStreaks };
  }
}
export type Progress = {
  number: number;
  seed: number;
  rosterSize?: number;
  mode: Mode;
  // Missing on saves that predate the new board filters.
  difficulty?: Difficulty;
  // Missing on v1 and Legacy saves; v2 uses decoupled cast and refined scoring.
  version?: GeneratorRevision;
  // Present on v2 Expert saves so all 12 rule pairings are explicit and balanced.
  twist?: Twist;
  priorSurprises: number;
  recent: string[];
  storyOffset: number;
  attempts: Pair[];
  chosen: number[];
  editing: boolean;
};
export type Session = { progress: Progress; board: Board };

function activeExpertCombo(
  b: Board,
): { mode?: ExpertBase; twist?: Twist } {
  const mode: ExpertBase | undefined =
    b.secret !== undefined
      ? "Surprise"
      : b.keeper !== undefined
        ? "Keeper"
        : b.slow !== undefined
          ? "Slow"
          : b.edges.some((e) => e[2])
            ? "One-way"
            : undefined;
  const twist: Twist | undefined =
    b.latecomer !== undefined
      ? "Latecomer"
      : b.skeptic !== undefined
        ? "Skeptic"
        : b.bff
          ? "Mag-BFF"
          : undefined;
  return { mode, twist };
}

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
  difficulty: Difficulty = previous?.progress.difficulty ?? "Normal",
): Session {
  const number = previous ? previous.progress.number + 1 : 1;
  const recent = previous
    ? [...previous.progress.recent, signature(previous.board)].slice(-5)
    : [];
  let mode: Mode;
  let twist: Twist | undefined;
  if (difficulty === "Expert") {
    const prev =
      previous?.progress.difficulty === "Expert"
        ? activeExpertCombo(previous.board)
        : undefined;
    const pool = prev
      ? expertCombos.filter(
          (c) => c.mode !== prev.mode && c.twist !== prev.twist,
        )
      : expertCombos;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    mode = picked.mode;
    twist = picked.twist;
  } else {
    const pool = previous
      ? modes.filter((m) => m !== previous.progress.mode)
      : modes;
    mode = pool[Math.floor(Math.random() * pool.length)];
  }
  const priorSurprises = previous
    ? previous.progress.priorSurprises +
      Number(previous.progress.mode === "Surprise")
    : 0;
  // Keep the seed self-contained so the workbench can reproduce a board.
  const lastCast = new Set(previous?.board.cast);
  const castOk = (s: number) =>
    !previous ||
    castForSeed(s, names.length).filter((id) => !lastCast.has(id)).length >= 6;
  const draw = () =>
    generate(seed, mode, {
      difficulty,
      version: currentVersion,
      twist,
    });
  while (!castOk(seed)) seed = (seed + 1) >>> 0;
  let board = draw();
  while (recent.includes(signature(board))) {
    seed = (seed + 1) >>> 0;
    while (!castOk(seed)) seed = (seed + 1) >>> 0;
    board = draw();
  }
  const progress: Progress = {
    number,
    seed,
    rosterSize: names.length,
    mode,
    difficulty,
    version: currentVersion,
    ...(twist ? { twist } : {}),
    priorSurprises,
    recent,
    storyOffset: previous?.progress.storyOffset ?? seed,
    attempts: [],
    chosen: [],
    editing: true,
  };
  return { board, progress };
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
      p.recent.length > 5 ||
      !p.recent.every((s) => typeof s === "string" && /^[1-8]{16}$/.test(s)) ||
      !Array.isArray(p.attempts) ||
      typeof p.editing !== "boolean"
    )
      return;
    // Earlier saves used a fixed six-puzzle rotation. Keep that board intact.
    if (p.mode === undefined && p.priorSurprises === undefined) {
      const prior = p.number - 1;
      p.mode = legacyModes[prior % legacyModes.length];
      p.priorSurprises = Math.floor(prior / legacyModes.length);
    }
    if (
      !modes.includes(p.mode) ||
      (p.difficulty === undefined &&
        !legacyModes.some((mode) => mode === p.mode)) ||
      (p.difficulty !== undefined &&
        p.difficulty !== "Normal" &&
        p.difficulty !== "Expert") ||
      (p.difficulty === "Expert" &&
        !expertModes.some((mode) => mode === p.mode)) ||
      (p.version !== undefined && p.version !== 1 && p.version !== 2) ||
      (p.version === 2 && p.difficulty === undefined) ||
      (p.version === 2 &&
        p.difficulty === "Expert" &&
        (p.twist === undefined ||
          !expertBases.some((mode) => mode === p.mode))) ||
      (p.twist !== undefined &&
        (!twists.includes(p.twist) ||
          p.difficulty !== "Expert" ||
          p.version !== 2 ||
          !expertBases.some((mode) => mode === p.mode))) ||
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
    const board = generate(p.seed, p.mode, {
      rosterSize,
      difficulty: p.difficulty ?? "Legacy",
      version: p.version ?? 1,
      twist: p.twist,
    });
    const valid = (picks: number[]) =>
      Array.isArray(picks) &&
      picks.length <= 2 &&
      new Set(picks).size === picks.length &&
      picks.every((i) => ids.includes(i) && canStart(board, i));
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
