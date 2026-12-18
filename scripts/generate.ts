import {
  expertBases,
  expertModes,
  generate,
  modes,
  twists,
  type Mode,
  type Twist,
} from "../lib/generator.ts";
const difficulty = process.argv[4] ?? "Normal";
const mode = (process.argv[2] ?? "Classic") as Mode;
const seed = Number(
  process.argv[3] ?? crypto.getRandomValues(new Uint32Array(1))[0],
);
const twist = process.argv[5] as Twist | undefined;
if (
  !modes.includes(mode) ||
  (difficulty !== "Normal" && difficulty !== "Expert") ||
  (difficulty === "Expert" && !expertModes.some((m) => m === mode)) ||
  (twist !== undefined &&
    (difficulty !== "Expert" ||
      !twists.includes(twist) ||
      !expertBases.some((m) => m === mode))) ||
  !Number.isInteger(seed) ||
  seed < 0 ||
  seed > 0xffffffff
)
  throw Error(
    "Choose a mode (" +
      modes.join(", ") +
      "), an unsigned 32-bit seed, Normal or Expert, and an optional Expert twist (" +
      twists.join(", ") +
      ") when using an Expert base (" +
      expertBases.join(", ") +
      "). Expert supports " +
      expertModes.join(", ") +
      ".",
  );
console.log(
  JSON.stringify(
    {
      seed,
      mode,
      difficulty,
      ...(twist ? { twist } : {}),
      board: generate(seed, mode, { difficulty, twist }),
    },
    null,
    2,
  ),
);
