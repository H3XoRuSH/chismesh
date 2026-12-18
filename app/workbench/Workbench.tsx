"use client";

import { useMemo, useState } from "react";
import { MapView, rules } from "../Board";
import {
  currentVersion,
  evaluate,
  expertBases,
  expertModes,
  generate,
  modes,
  twists,
  type Difficulty,
  type GeneratorRevision,
  type Mode,
  type Twist,
} from "../../lib/generator";
import {
  goal,
  nameOf,
  simulate,
  solve,
  type Board,
  type Pair,
} from "../../lib/game";
import { restorePuzzle, saveKey } from "../../lib/session";

function toggleEdge(b: Board, a: number, c: number) {
  if (
    a === c ||
    Math.abs((a % 4) - (c % 4)) > 1 ||
    Math.abs(Math.floor(a / 4) - Math.floor(c / 4)) > 1
  )
    return "Choose two different neighbors one grid step apart.";
  const edges = b.edges.slice();
  const idx = edges.findIndex(
    ([u, v]) => (u === a && v === c) || (v === a && u === c),
  );
  if (idx >= 0) edges.splice(idx, 1);
  else {
    if (
      edges.some(
        ([u, v]) =>
          u + v === a + c &&
          Math.abs(u - v) > 1 &&
          Math.abs(u - v) !== 4 &&
          Math.abs(a - c) > 1 &&
          Math.abs(a - c) !== 4,
      )
    )
      return "That diagonal would cross an existing friendship.";
    edges.push([a, c]);
  }
  return { ...b, edges };
}

export default function Workbench() {
  const [mode, setMode] = useState<Mode>("Classic");
  const [seed, setSeed] = useState(1);
  const [max, setMax] = useState(2);
  const [difficulty, setDifficulty] = useState<Difficulty>("Normal");
  const [genVersion, setGenVersion] = useState<GeneratorRevision | "Legacy">(
    currentVersion,
  );
  const [twist, setTwist] = useState<Twist | "Auto">("Latecomer");
  const choices = difficulty === "Expert" ? expertModes : modes;
  const usesExplicitTwist =
    genVersion === 2 &&
    difficulty === "Expert" &&
    expertBases.some((m) => m === mode);
  const [board, setBoard] = useState<Board>(() => generate(1, "Classic"));
  const [picks, setPicks] = useState<number[]>([]);
  const [edit, setEdit] = useState(false);
  const [compact, setCompact] = useState(false);
  const [hint, setHint] = useState("");
  const [round, setRound] = useState(3);
  const { wins, near } = useMemo(() => solve(board), [board]);
  const issue = useMemo(
    () =>
      genVersion === "Legacy"
        ? evaluate(board, "Legacy", max, 1)
        : evaluate(board, difficulty, max, genVersion),
    [board, difficulty, max, genVersion],
  );
  const result = picks.length === 2 ? simulate(board, picks) : undefined;
  function reset(b: Board) {
    setPicks([]);
    setHint("");
    setBoard(b);
    setRound(3);
  }
  function choose(i: number) {
    if (!edit || !picks.length) {
      setPicks(
        picks.includes(i)
          ? picks.filter((x) => x !== i)
          : picks.slice(-1).concat(i),
      );
      setRound(3);
    } else {
      const updated = toggleEdge(board, picks[0], i);
      if (typeof updated === "string") {
        setHint(updated);
        setPicks([]);
      } else reset(updated);
    }
  }
  function reroll(value: number) {
    try {
      const effectiveDifficulty =
        genVersion === "Legacy" ? "Legacy" : difficulty;
      const effectiveVersion: GeneratorRevision =
        genVersion === "Legacy" ? 1 : genVersion;
      reset(
        generate(value, mode, {
          maxWins: max,
          difficulty: effectiveDifficulty,
          version: effectiveVersion,
          twist:
            usesExplicitTwist && twist !== "Auto" ? twist : undefined,
        }),
      );
      setSeed(value);
    } catch {
      setHint("Try another seed or a higher win limit.");
    }
  }
  function show(p: Pair) {
    setPicks(p);
    setRound(3);
    setEdit(false);
  }
  return (
    <main className="workbench">
      <header>
        <h2>Puzzle workbench</h2>
        <a href="/">Play ChisMesh</a>
      </header>
      <div className="bench">
        <div>
          <div
            className="boardWrap"
            style={{ maxWidth: compact ? 296 : "100%" }}
          >
            <MapView
              b={board}
              picks={picks}
              choose={choose}
              locked={false}
              editLinks={edit}
              result={result}
              round={Math.min(round, result?.turns ?? 3)}
            />
          </div>
          <div className="row">
            <label>
              <input
                type="checkbox"
                checked={compact}
                onChange={() => setCompact(!compact)}
              />{" "}
              320px preview
            </label>
            <label>
              <input
                type="checkbox"
                checked={edit}
                onChange={() => {
                  setEdit(!edit);
                  setPicks([]);
                  setHint("");
                }}
              />{" "}
              Edit links
            </label>
          </div>
          <p>
            {edit
              ? "Pick adjacent neighbors to add or remove a link."
              : "Pick two neighbors to simulate their spread."}
          </p>
          {hint && <p role="alert">{hint}</p>}
          {result && (
            <div className="row">
              <label>
                Round {Math.min(round, result.turns)}{" "}
                <input
                  type="range"
                  min={0}
                  max={result.turns}
                  value={Math.min(round, result.turns)}
                  onChange={(e) => setRound(+e.target.value)}
                />
              </label>
              <b>
                {
                  result.heard.filter(
                    (t, i) => t >= 0 && t <= round && i !== board.secret,
                  ).length
                }
                /{goal(board)} heard it
              </b>
              {result.leaked && <b>Secret leaked</b>}
              {result.early && <b>Latecomer heard too early</b>}
              {result.apart && <b>Mag-BFF out of sync</b>}
            </div>
          )}
        </div>
        <section>
          <button
            className="secondary"
            onClick={() => {
              try {
                const current = restorePuzzle(localStorage.getItem(saveKey));
                if (!current) {
                  setHint("Play a puzzle first to save it here.");
                  return;
                }
                setSeed(current.progress.seed);
                setMode(current.progress.mode);
                setDifficulty(current.progress.difficulty ?? "Normal");
                setGenVersion(
                  current.progress.difficulty === undefined
                    ? "Legacy"
                    : (current.progress.version ?? 1),
                );
                setTwist(current.progress.twist ?? "Auto");
                setMax(current.progress.difficulty === "Expert" ? 1 : 2);
                reset(current.board);
              } catch {
                setHint("Browser storage unavailable.");
              }
            }}
          >
            Load current puzzle
          </button>
          <div className="row">
            <select
              aria-label="Difficulty"
              value={difficulty}
              onChange={(e) => {
                const level = e.target.value as Difficulty;
                setDifficulty(level);
                if (genVersion === "Legacy") setGenVersion(currentVersion);
                setMax(level === "Expert" ? 1 : 2);
                if (level === "Expert") {
                  if (!expertBases.some((m) => m === mode)) setMode("Keeper");
                  if (twist === "Auto") setTwist("Latecomer");
                }
              }}
            >
              <option>Normal</option>
              <option>Expert</option>
            </select>
            <select
              aria-label="Generator"
              value={String(genVersion)}
              onChange={(e) => {
                const val = e.target.value;
                setGenVersion(
                  val === "Legacy"
                    ? "Legacy"
                    : (Number(val) as GeneratorRevision),
                );
              }}
            >
              <option value="2">v2</option>
              <option value="1">v1</option>
              <option value="Legacy">Legacy</option>
            </select>
            <select
              aria-label="Mode"
              value={mode}
              onChange={(e) => setMode(e.target.value as Mode)}
            >
              {choices.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
            {usesExplicitTwist && (
              <select
                aria-label="Twist"
                value={twist}
                onChange={(e) => setTwist(e.target.value as Twist | "Auto")}
              >
                <option value="Auto">Auto twist</option>
                {twists.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            )}
            <label>
              Seed{" "}
              <input
                type="number"
                value={seed}
                onChange={(e) => setSeed(+e.target.value)}
              />
            </label>
            <label>
              Max wins{" "}
              <select
                disabled={difficulty === "Expert"}
                value={max}
                onChange={(e) => setMax(+e.target.value)}
              >
                {[1, 2].map((i) => (
                  <option key={i}>{i}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="row">
            <button className="secondary" onClick={() => reroll(seed)}>
              Generate
            </button>
            <button
              className="secondary"
              onClick={() => reroll(Math.floor(Math.random() * 1e6))}
            >
              Random seed
            </button>
          </div>
          {rules(board).map((r) => (
            <p key={r.text}>{r.text}</p>
          ))}
          <h3>
            {wins.length} winning {wins.length === 1 ? "pair" : "pairs"} ·{" "}
            {near.length} near {near.length === 1 ? "miss" : "misses"}
          </h3>
          <div className="row">
            {wins.map((p) => (
              <button
                key={p.join()}
                className="secondary"
                onClick={() => show(p)}
              >
                {p.map((i) => nameOf(board, i)).join(" + ")}
              </button>
            ))}
          </div>
          <p>{issue || "Board passes validation."}</p>
          <button
            className="primary"
            disabled={!!issue}
            onClick={() => {
              const a = document.createElement("a");
              a.href =
                "data:application/json;charset=utf-8," +
                encodeURIComponent(JSON.stringify(board));
              a.download = "chismesh-board.json";
              a.click();
            }}
          >
            Export approved board
          </button>
        </section>
      </div>
    </main>
  );
}
