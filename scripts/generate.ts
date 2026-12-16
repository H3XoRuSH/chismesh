import { generate, modes, type Mode } from "../lib/generator.ts";
const mode = (process.argv[2] ?? "Classic") as Mode;
const seed = Number(
  process.argv[3] ?? crypto.getRandomValues(new Uint32Array(1))[0],
);
if (
  !modes.includes(mode) ||
  !Number.isInteger(seed) ||
  seed < 0 ||
  seed > 0xffffffff
)
  throw Error(
    "Choose a mode (" +
      modes.join(", ") +
      ") and an optional unsigned 32-bit seed.",
  );
console.log(
  JSON.stringify({ seed, mode, board: generate(seed, mode) }, null, 2),
);
