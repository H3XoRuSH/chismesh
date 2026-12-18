<p align="center">
  <img src="app/icon.svg" alt="ChisMesh speech balloon icon" width="48" height="48">
</p>

<h1 align="center">ChisMesh</h1>

<p align="center">
  A browser-based Filipino logic puzzle where you pick two neighbors to spread a rumor across a 4x4 barangay map in three rounds.
</p>

ChisMesh generates deterministic graph-propagation puzzles on a 16-neighbor grid drawn from a 32-character cast. Each puzzle pairs a Filipino story from `lib/rumors.ts` (80 standard rumors and 20 surprise-party setups) with a board that has a small set of winning starter pairs.

The app builds as a static Next.js 16 site with React 19. It stores progress in the browser, synthesizes click and wave tones with the Web Audio API, and respects `prefers-reduced-motion`.

## Gameplay and rules

Each board displays 16 neighbors connected by friendship lines. You select 2 starting neighbors and tap **Spread the chismis** to run a 3-round propagation wave:

1. Round 0 starts with your 2 chosen neighbors knowing the rumor.
2. Each subsequent round, every informed neighbor passes the rumor simultaneously along all outgoing links, moving one step per round.
3. You win when every required neighbor hears the rumor within 3 rounds, all timing rules hold, and no protected neighbor hears it.

You can test as many distinct pairs as you want on the same board, while duplicate pairs are blocked. After a failed attempt, numbered badges mark the round each neighbor heard the rumor, `?` marks anyone who missed it, and the **How to play** dialog exposes a **Show one solution** preview.

## Puzzle modes

Open **Settings** from the gear icon to turn sound on or off and switch between **Normal** and **Expert**. Each mode saves its own puzzle. Both use a 4×4 map, two starters and three rounds. Normal draws from the nine variants below. Expert rotates across all 12 pairings of Latecomer, Skeptic or Mag-BFF with Keeper, Slow, One-way or Surprise without repeating either rule back-to-back. Each difficulty avoids repeating recent graph degree signatures.

| Mode | Active rules | Propagation effect |
| --- | --- | --- |
| `Classic` | Standard links | All links are two-way; reach all 16 neighbors in 3 rounds. |
| `Keeper` | 1 keeper | One interior neighbor hears the rumor and never passes it on. |
| `Slow` | 1 slow neighbor | One interior neighbor waits an extra round (2 rounds total) before forwarding, including when picked as a starter. |
| `One-way` | 3 directed links | Three edges carry arrows and transmit only in the arrow direction. |
| `Mixed` | 1 keeper, 1 slow, 2 one-way | Combines a keeper, a slow neighbor, and 2 directed links on one board. |
| `Surprise` | 1 secret neighbor | One outer neighbor must stay uninformed while the other 15 hear the rumor. |
| `Latecomer` | 1 latecomer | This neighbor must first hear the rumor in round 3 and cannot start. |
| `Skeptic` | 1 skeptic | Two different friends must tell this neighbor, together or in separate rounds. The ½ badge marks the first report. The Skeptic cannot start and forwards the rumor one round after confirmation. |
| `Mag-BFF` | 2 best friends | Both friends must first hear the rumor in the same round. |

The generator checks every legal starting pair. New boards must pass these checks in `lib/generator.ts`.

- The graph is connected.
- No single starter wins alone.
- Normal has one or two winning pairs. Expert has exactly one.
- Every required neighbor has a possible incoming source, or two for the Skeptic.
- One near miss or timing trap shares a starter with a solution. Another misses just one person (or fails only on timing) and shares neither starter with any solution. In Expert this decoy must have high combined outgoing links without locking out the top hub from winning.
- The two most connected eligible senders cannot win together. Picking both best friends or starting with the Keeper cannot solve the puzzle.
- Removing any special role (excluding the Keeper as a starter) or converting the arrows to two-way links must change which legal pairs win.
- Quality scoring in `v2` penalizes forced and double-forced starters, proportional tied greedy picks, trivial round-0/1 decoys, and uses pair-aware Skeptic coverage.

Saved puzzles from earlier generator versions (`Legacy` and `v1`) keep their original boards until you advance.

## Getting started

Requires Node.js 22.6 or newer (used for `--experimental-strip-types` and `node:test`).

1. Install dependencies:

   ```bash
   npm install
   ```

2. Start the development server:

   ```bash
   npm run dev
   ```

3. Open `http://localhost:3000` in your browser.

To build and serve the static export locally instead:

```bash
npm run build
npm start
```

`npm start` serves the `out/` directory on `http://127.0.0.1:3000` via `scripts/serve.mjs`. Set the `PORT` environment variable to change the listening port.

## Scripts

| Command | Source | Purpose |
| --- | --- | --- |
| `npm run dev` | `next dev --webpack` | Runs the local dev server and enables `/workbench/`. |
| `npm run build` | `next build --webpack` | Exports the static site to `out/`. |
| `npm start` | `scripts/serve.mjs` | Serves `out/` on `127.0.0.1:3000` (or `PORT`). |
| `npm run generate -- [Mode] [Seed] [Difficulty] [Twist]` | `scripts/generate.ts` | Prints a validated board as JSON. Defaults to Classic and Normal. Pass an optional Expert twist for exact `v2` reproduction, e.g. `npm run generate -- Surprise 42 Expert Latecomer`. |
| `npm run benchmark -- [--compare] [--count N] [--version 1\|2]` | `scripts/benchmark.ts` | Benchmarks latency and quality metrics across all Normal modes and all 12 Expert combinations. |
| `npm run check` | `tsc --noEmit` | Runs TypeScript type-checking across the workspace. |
| `npm test` | `tests/engine.test.ts` | Runs engine, generator, cast, and persistence tests with `node:test`. |
| `npm run test:browser` | `tests/browser.mjs` | Runs Playwright end-to-end checks against a running server. |

> [!NOTE]
> `npm run test:browser` expects a server running at `BASE_URL` (defaults to `http://127.0.0.1:3000`). Pass `CHROME_PATH` to target a local Chromium binary, and set `WORKBENCH=1` when testing against `npm run dev` to include `/workbench/` checks.

## Puzzle workbench

When running `npm run dev`, open `http://localhost:3000/workbench/` to inspect and edit boards. The route calls `notFound()` outside development builds (`app/workbench/page.tsx`).

You can load your current saved puzzle from `localStorage` or generate new boards by mode, seed, and win limit. The editor also lets you toggle non-crossing links on the map, scrub rounds 0 to 3, preview a 320px width, and export validated boards as `chismesh-board.json`.

## Project structure

```text
app/
  Game.tsx           Main game UI, wave animation, Web Audio tones, and localStorage sync (chismis-endless-v1, chismis-sound)
  Board.tsx          Interactive 4x4 SVG map, directed arrows, round badges, and ARIA labels
  Art.tsx            Displays each neighbor's tile from the preloaded portrait sheet, with initials as a fallback
  portraits.svg/     Combines all 32 Microsoft Fluent Emoji portraits from public/fluent/ into one static SVG at build time
  workbench/         Development-only puzzle inspector and board editor
lib/
  game.ts            Propagation simulator (simulate), exhaustive solver (solve), and neighbor roster
  portraits.ts       Shared tile positions for building and displaying the portrait sheet
  generator.ts       Seeded planar graph generator (generate), v2/v1/Legacy versioning, mode rules, and validator (evaluate)
  quality.ts         Pair-aware Skeptic coverage, proportional greedy scoring, decoy tiers, and graph metrics
  session.ts         Puzzle progression, 12-combo Expert rotation, decoupled cast checks, and save validation
  rumors.ts          Filipino rumor and surprise-mode story pairs with win punchlines
scripts/
  benchmark.ts       Repeatable v1 vs v2 generator quality and latency benchmark
  generate.ts        CLI board generator
  serve.mjs          Local static server for out/
tests/
  engine.test.ts     Unit tests for simulation, generation, cast assets, and save restoration
  browser.mjs        Playwright end-to-end and responsive layout checks
```
