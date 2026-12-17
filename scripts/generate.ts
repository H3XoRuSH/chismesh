import { generate, modes, expertModes, type Mode } from "../lib/generator.ts";
const difficulty = process.argv[4] ?? "Normal";
const mode = (process.argv[2] ?? "Classic") as Mode;
const seed = Number(
  process.argv[3] ?? crypto.getRandomValues(new Uint32Array(1))[0],
);
if (
  !modes.includes(mode) ||
  (difficulty !== "Normal" && difficulty !== "Expert") ||
  (difficulty === "Expert" && !expertModes.some((m) => m === mode)) ||
  !Number.isInteger(seed) ||
  seed < 0 ||
  seed > 0xffffffff
)
  throw Error(
    "Choose a mode (" +
      modes.join(", ") +
      "), an unsigned 32-bit seed and Normal or Expert. Expert supports " +
      expertModes.join(", ") +
      ".",
  );
console.log(
  JSON.stringify(
    { seed, mode, difficulty, board: generate(seed, mode, { difficulty }) },
    null,
    2,
  ),
);
