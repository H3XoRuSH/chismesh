"use client";

import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ArrowRight,
  CircleHelp,
  Flame,
  MessageCircleMore,
  Settings,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  emptyStreaks,
  storyFor,
  nextPuzzle,
  restorePuzzle,
  restoreStreaks,
  saveKey,
  streakKey,
  type Session,
  type Streaks,
} from "../lib/session";
import {
  canStart,
  goal,
  nameOf,
  samePair,
  simulate,
  solve,
  type Pair,
} from "../lib/game";
import type { Difficulty } from "../lib/generator";
import { MapView, rules } from "./Board";
import { portraitSheet, PortraitsAvailable } from "./Art";

// Let the last wave settle before passing the rumor on.
const PAUSE_MS = 280;
const TRAVEL_MS = 870;

function Logo() {
  return <h1 className="logo">ChisMesh</h1>;
}

function ByGabLink() {
  return (
    <a
      className="bygab"
      href="https://bygab.dev"
      aria-label="More projects on bygab.dev"
      title="bygab.dev"
    >
      <svg viewBox="0 0 310 96" aria-hidden="true">
        <path
          fillRule="evenodd"
          d="M0 0h16v27q6-8 17-8c15 0 25 12 25 29S48 77 33 77q-12 0-17-9v7H0zm29 33c-8 0-13 6-13 15s5 15 13 15 13-6 13-15-5-15-13-15Z"
        />
        <path d="M55 21h17l12 34 11-34h17L90 78Q84 96 66 96h-7V83h6q8 0 10-8Z" />
        <path
          fillRule="evenodd"
          d="M151 21h16v48q0 27-30 27-23 0-27-18h17q2 6 11 6 13 0 13-14v-5q-6 8-17 8c-15 0-25-11-25-27 0-15 10-27 25-27q11 0 17 8zm-13 12c-8 0-13 5-13 13s5 14 13 14 13-6 13-14-5-13-13-13Z"
        />
        <path
          fillRule="evenodd"
          d="M211 75v-6q-6 8-19 8c-12 0-20-7-20-17 0-13 9-17 23-19l15-2v-1q0-7-10-7-9 0-10 7h-16q2-19 27-19 25 0 25 22v34zm-1-26-11 2q-11 1-11 8 0 6 9 6 13 0 13-13Z"
        />
        <path
          transform="translate(232 0)"
          fillRule="evenodd"
          d="M0 0h16v27q6-8 17-8c15 0 25 12 25 29S48 77 33 77q-12 0-17-9v7H0zm29 33c-8 0-13 6-13 15s5 15 13 15 13-6 13-15-5-15-13-15Z"
        />
        <path className="bygabPeriod" d="M295 60h15v15h-15z" />
      </svg>
    </a>
  );
}

function Tutorial() {
  const [step, setStep] = useState(0);
  return (
    <>
      <h2>How to play</h2>
      <p>
        Pick two neighbors and tap <b>Spread the chismis</b>. Reach everyone
        within three rounds.
      </p>
      <div className="demo" aria-hidden="true">
        {["A", "B", "C", "D", "E", "F", "G"].map((c, i) => (
          <span key={c} className={Math.min(i, 6 - i) <= step ? "on" : ""}>
            {c}
          </span>
        ))}
      </div>
      <p aria-live="polite">
        {
          [
            "A and G know at the start. This costs zero rounds.",
            "B and F hear the news in round one.",
            "B and F tell C and E in round two.",
            "D hears it from both sides. Everyone knows!",
          ][step]
        }
      </p>
      <button className="secondary" onClick={() => setStep((step + 1) % 4)}>
        {step === 3 ? "Reset example" : "Play round " + (step + 1)}
      </button>
      <p>
        Each line is a friendship. News travels one step per round. Arrows only
        go one way. Check the rules beside the map for special neighbors.
      </p>
      <p>
        Tap a pick to remove it. After a miss, numbers show when people heard
        it. A question mark means they missed out.
      </p>
    </>
  );
}

export default function Game() {
  const [session, setSession] = useState<Session>();
  const [streaks, setStreaks] = useState<Streaks>(emptyStreaks);
  const sheet = useRef<HTMLImageElement>(null);
  const [portraitsReady, setPortraitsReady] = useState<boolean>();
  const [skipped, setSkipped] = useState<{
    session: Session;
    streak: number;
  }>();
  const parked = useRef<Session | undefined>(undefined);
  const [sound, setSound] = useState(true);
  const settings = useRef<HTMLDialogElement>(null);
  const gear = useRef<HTMLButtonElement>(null);
  const [temporary, setTemporary] = useState(false);
  const [revision, setRevision] = useState(0);
  const audio = useRef<AudioContext | null>(null);

  function save(value: Session) {
    setSession(value);
    try {
      localStorage.setItem(saveKey, JSON.stringify(value.progress));
    } catch {
      setTemporary(true);
    }
  }

  function setModeStreak(difficulty: Difficulty, count: number) {
    const next = { ...streaks, [difficulty]: Math.max(0, count) };
    setStreaks(next);
    try {
      localStorage.setItem(streakKey, JSON.stringify(next));
    } catch {
      setTemporary(true);
    }
  }

  function switchDifficulty(difficulty: Difficulty) {
    if (!session || (session.progress.difficulty ?? "Normal") === difficulty)
      return;
    const key = saveKey + "-parked";
    let previous = parked.current;
    try {
      previous = restorePuzzle(localStorage.getItem(key)) ?? previous;
      localStorage.setItem(key, JSON.stringify(session.progress));
    } catch {
      setTemporary(true);
    }
    parked.current = session;
    setSkipped(undefined);
    save(
      previous && (previous.progress.difficulty ?? "Normal") === difficulty
        ? previous
        : nextPuzzle(undefined, undefined, difficulty),
    );
  }

  function enableAudio() {
    if (!window.AudioContext) return;
    try {
      audio.current ??= new AudioContext();
      void audio.current.resume();
    } catch {
      /* Audio is optional. */
    }
  }

  function toggleSound() {
    if (!sound) {
      enableAudio();
      tone(510);
    }
    setSound(!sound);
    try {
      localStorage.setItem("chismis-sound", sound ? "off" : "on");
    } catch {}
  }

  function tone(pitch: number) {
    const ctx = audio.current;
    if (!ctx) return;
    const osc = ctx.createOscillator(),
      gain = ctx.createGain(),
      t = ctx.currentTime;
    osc.type = "sine";
    osc.frequency.value = pitch;
    osc.frequency.exponentialRampToValueAtTime(pitch * 1.35, t + 0.09);
    gain.gain.setValueAtTime(0.07, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(t + 0.2);
  }

  useEffect(() => {
    const image = sheet.current!;
    void image.decode().then(
      () => setPortraitsReady(true),
      () => setPortraitsReady(false),
    );
  }, []);

  useEffect(() => {
    try {
      setSound(localStorage.getItem("chismis-sound") !== "off");
    } catch {}
    let saved: Session | undefined;
    try {
      saved = restorePuzzle(localStorage.getItem(saveKey));
      setStreaks(restoreStreaks(localStorage.getItem(streakKey)));
    } catch {
      setTemporary(true);
    }
    if (saved) setSession(saved);
    else save(nextPuzzle());

    function sync(event: StorageEvent) {
      if (event.key === streakKey) {
        setStreaks(restoreStreaks(event.newValue));
        return;
      }
      if (event.key !== saveKey) return;
      const current = restorePuzzle(event.newValue);
      if (current) {
        setSession(current);
        setSkipped(undefined);
        setRevision((v) => v + 1);
      }
    }
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("storage", sync);
      void audio.current?.close();
    };
  }, []);

  if (!session || portraitsReady === undefined)
    return (
      <main className="loading">
        <img
          ref={sheet}
          hidden
          src={portraitSheet}
          alt=""
          fetchPriority="high"
        />
        <Logo />
        <p role="status">Loading the chismis…</p>
        <noscript>
          <p>ChisMesh needs JavaScript to play.</p>
        </noscript>
      </main>
    );
  const difficulty: Difficulty = session.progress.difficulty ?? "Normal";
  return (
    <PortraitsAvailable value={portraitsReady}>
      <Puzzle
        key={
          difficulty +
          "-" +
          session.progress.number +
          "-" +
          revision
        }
        session={session}
        streak={streaks[difficulty]}
        setStreak={(count) => setModeStreak(difficulty, count)}
        settingsButton={
          <button
            ref={gear}
            className="icon"
            aria-label="Settings"
            aria-haspopup="dialog"
            onClick={() => settings.current?.showModal()}
          >
            <Settings />
          </button>
        }
        save={save}
        skipped={skipped}
        setSkipped={setSkipped}
        sound={sound}
        enableAudio={enableAudio}
        tone={tone}
        temporary={temporary}
      />
      <dialog
        ref={settings}
        aria-labelledby="settings-title"
        onClose={() => gear.current?.focus({ preventScroll: true })}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
      >
        <article className="settings">
          <button
            className="icon close"
            aria-label="Close"
            onClick={() => settings.current?.close()}
          >
            <X />
          </button>
          <h2 id="settings-title">Settings</h2>
          <button
            className="soundSwitch"
            role="switch"
            aria-checked={sound}
            onClick={toggleSound}
          >
            {sound ? <Volume2 size={19} /> : <VolumeX size={19} />}
            Sound
            <span aria-hidden="true" />
          </button>
          <h3 id="mode-label">Game mode</h3>
          <div className="difficulty" role="group" aria-labelledby="mode-label">
            {(["Normal", "Expert"] as const).map((level) => (
              <button
                key={level}
                aria-pressed={
                  (session.progress.difficulty ?? "Normal") === level
                }
                onClick={() => switchDifficulty(level)}
              >
                {level}
              </button>
            ))}
          </div>
          <p>
            Expert combines rules and has one winning pair. Each mode saves your
            progress separately.
          </p>
        </article>
      </dialog>
    </PortraitsAvailable>
  );
}

function Puzzle({
  session,
  streak,
  setStreak,
  settingsButton,
  save,
  skipped,
  setSkipped,
  sound,
  enableAudio,
  tone,
  temporary,
}: {
  session: Session;
  streak: number;
  setStreak: (count: number) => void;
  settingsButton: ReactNode;
  save: (state: Session) => void;
  skipped?: { session: Session; streak: number };
  setSkipped: (state?: { session: Session; streak: number }) => void;
  sound: boolean;
  enableAudio: () => void;
  tone: (pitch: number) => void;
  temporary: boolean;
}) {
  const { progress, board: b } = session;
  const { attempts, chosen, editing } = progress;
  const story = storyFor(progress);
  const [playing, setPlaying] = useState(false);
  const phase = playing ? "play" : editing ? "edit" : "result";
  const [round, setRound] = useState(0);
  const [solution, setSolution] = useState<Pair>();
  const [peeked, setPeeked] = useState(false);
  const [hint, setHint] = useState("");
  const [modal, setModal] = useState<"help" | "rumor">("help");
  const dialog = useRef<HTMLDialogElement>(null);
  const layout = useRef<HTMLDivElement>(null);
  const locked = phase !== "edit";
  const last = attempts.at(-1);
  const picks = solution || (locked ? last || [] : chosen);
  const result = locked && picks.length ? simulate(b, picks) : undefined;
  const turns = result?.turns ?? 0;
  const finished = phase === "result" && !solution && result?.won;
  const duplicate =
    chosen.length === 2 && attempts.some((p) => samePair(p, chosen as Pair));
  const target = goal(b);
  const displayStreak =
    playing && result?.won && !peeked ? Math.max(0, streak - 1) : streak;

  function revealSolution() {
    setSolution(solve(b).wins[0]);
    if (!peeked) {
      setPeeked(true);
      if (streak > 0) setStreak(0);
    }
  }

  function next() {
    if (!finished) {
      setSkipped(
        attempts.length > 0 || chosen.length > 0
          ? { session, streak }
          : undefined,
      );
      if (streak > 0) setStreak(0);
    } else {
      setSkipped(undefined);
    }
    save(nextPuzzle(session));
    window.scrollTo(0, 0);
  }

  function undoSkip() {
    if (!skipped) return;
    const previous = skipped;
    setSkipped(undefined);
    save(previous.session);
    if (previous.streak !== streak) setStreak(previous.streak);
  }

  const playTone = useEffectEvent((pitch: number) => {
    if (sound) tone(pitch);
  });

  useLayoutEffect(() => {
    if (!playing) return;
    const area = layout.current!;
    const started = performance.now();
    let frame: number;
    playTone(400 + round * 125);

    // One clock drives all links in this wave. Only commit the new listeners
    // when the pulse reaches them, including on the final round.
    function tick(now: number) {
      const progress = Math.max(0, (now - started - PAUSE_MS) / TRAVEL_MS);
      if (progress < 1) {
        area.style.setProperty("--progress", String(progress));
        frame = requestAnimationFrame(tick);
        return;
      }
      area.style.setProperty("--progress", "1");
      if (round + 1 >= turns) {
        playTone(750);
        setPlaying(false);
      } else setRound(round + 1);
    }
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      area.style.removeProperty("--progress");
    };
  }, [playing, round, turns]);

  function submit() {
    if (locked || chosen.length !== 2 || duplicate) return;
    const pair = chosen as Pair;
    const won = simulate(b, pair).won;
    save({
      board: b,
      progress: {
        ...progress,
        attempts: [...attempts, pair],
        editing: false,
      },
    });
    if (won && !peeked) setStreak(streak + 1);
    if (sound) enableAudio();
    setHint("");
    setRound(0);
    setPlaying(!matchMedia("(prefers-reduced-motion: reduce)").matches);
  }
  function choose(i: number) {
    if (locked || !canStart(b, i)) return;
    const remove = chosen.includes(i);
    if (!remove && chosen.length === 2) {
      setHint("Tap a starter to change your pick.");
      return;
    }
    if (sound) {
      enableAudio();
      tone(remove ? 270 : chosen.length ? 610 : 470);
    }
    setHint("");
    setSkipped(undefined);
    save({
      board: b,
      progress: {
        ...progress,
        chosen: remove ? chosen.filter((j) => j !== i) : [...chosen, i],
      },
    });
  }
  function open(which: typeof modal) {
    setModal(which);
    dialog.current?.showModal();
  }

  const shownRound = playing ? round : turns;
  const count = result?.heard.filter(
    (t, i) => i !== b.secret && t >= 0 && t <= shownRound,
  ).length;
  const miss =
    result &&
    (result.missed.length > 3
      ? result.missed.length + " neighbors"
      : result.missed.map((i) => nameOf(b, i)).join(", "));
  const starters = picks.map((i) => nameOf(b, i)).join(" and ");
  const violation = result?.early
    ? nameOf(b, b.latecomer!) + " heard it too soon"
    : result?.apart
      ? "Mag-BFF out of sync"
      : result && b.skeptic !== undefined && result.missed.includes(b.skeptic)
        ? nameOf(b, b.skeptic) +
          " needs " +
          (result.firstReport < 0 ? "two sources" : "one more source")
        : null;
  const status = playing
    ? "Round " + (round + 1) + " of " + turns
    : solution
      ? "One winning pair"
      : result?.won
        ? "Kalat na!"
        : result?.leaked
          ? "Naku, nabuking!"
          : result
            ? (violation ?? result.reach + "/" + target + " heard it")
            : picks.length === 2
              ? starters
              : picks.length === 1
                ? "Pick one more"
                : "Pick two neighbors";
  const detail =
    result && !playing
      ? result.won
        ? starters +
          " reached all " +
          target +
          " neighbors in " +
          turns +
          " rounds."
        : [
            result.leaked && nameOf(b, b.secret!) + " heard it.",
            result.leaked && violation && violation + ".",
            miss && miss + " missed out.",
            !miss &&
              !result.leaked &&
              "Everyone heard it, but the timing was off.",
          ]
            .filter(Boolean)
            .join(" ")
      : null;

  return (
    <main className="game">
      <header>
        <Logo />
        <nav>
          <span
            className={"streak" + (displayStreak > 0 ? " active" : "")}
            aria-label={
              displayStreak === 1
                ? "1-puzzle streak"
                : displayStreak + "-puzzle streak"
            }
            title={
              displayStreak === 1
                ? "1 puzzle solved in a row"
                : displayStreak + " puzzles solved in a row"
            }
          >
            <Flame size={15} aria-hidden="true" />
            <span key={displayStreak} className="streakNum">
              {displayStreak}
            </span>
          </span>
          <button
            className={"icon storyButton" + (finished ? " hasPayoff" : "")}
            aria-label={
              finished ? "Read the chismis payoff" : "Read the chismis"
            }
            onClick={() => open("rumor")}
          >
            <MessageCircleMore />
          </button>
          <button
            className="help"
            onClick={() => open("help")}
            aria-label="How to play"
          >
            <CircleHelp size={18} />
            <span>How to play</span>
          </button>
          {settingsButton}
        </nav>
      </header>
      <div className="layout" ref={layout}>
        <aside className="rumor">
          <div className="eyebrow">The chismis</div>
          <p lang="fil">“{story[0]}”</p>
          {finished && (
            <p className="payoff" lang="fil">
              {story[1]}
            </p>
          )}
        </aside>
        <div className="boardWrap">
          <MapView
            b={b}
            picks={picks}
            choose={choose}
            onBlocked={(i) =>
              setHint(nameOf(b, i) + " can’t start. Pick another neighbor.")
            }
            locked={locked}
            result={result}
            round={shownRound}
            playing={playing}
          />
        </div>
        <section className="controls">
          <div aria-live="polite" aria-atomic="true">
            <h2>{status}</h2>
            <p className="instruction">
              {detail ||
                (playing
                  ? count + " of " + target + " neighbors have heard it."
                  : b.secret !== undefined
                    ? "Spread the news in 3 rounds, one friendship per round."
                    : "Reach everyone in three rounds. News travels one friendship per round.")}
            </p>
            {finished && (
              <p className="payoffInline" lang="fil">
                {story[1]}
              </p>
            )}
          </div>
          {!finished && (
            <div className="rules">
              {rules(b).map(({ Icon, text }) => (
                <div key={text}>
                  <span>
                    <Icon size={16} />
                  </span>
                  {text}
                </div>
              ))}
            </div>
          )}
        </section>
        <section className="actions">
          {!locked && (hint || duplicate) ? (
            <small role="status">
              {hint || "Already tried. Swap one of your picks."}
            </small>
          ) : !locked && skipped ? (
            <div className="skipNotice" role="status">
              <span>Puzzle skipped.</span>
              <button type="button" className="textBtn" onClick={undoSkip}>
                Undo
              </button>
            </div>
          ) : null}
          {playing ? (
            <button className="primary" onClick={() => setPlaying(false)}>
              Skip animation
            </button>
          ) : !locked ? (
            <button
              className="primary"
              onClick={submit}
              disabled={chosen.length !== 2 || duplicate}
            >
              Spread the chismis
            </button>
          ) : solution ? (
            <button className="primary" onClick={() => setSolution(undefined)}>
              Back to my result
            </button>
          ) : finished ? (
            <button className="primary nextPuzzle" onClick={next}>
              Next puzzle <ArrowRight size={16} />
            </button>
          ) : (
            <>
              <button
                className="primary"
                onClick={() => {
                  save({ board: b, progress: { ...progress, editing: true } });
                  setHint("Tap a starter to change your pick.");
                }}
              >
                Try again
              </button>
              {attempts.length >= 2 && (
                <button
                  type="button"
                  className="textBtn solutionBtn"
                  onClick={revealSolution}
                >
                  Peek at a solution
                </button>
              )}
            </>
          )}
          {temporary && (
            <small>
              Storage unavailable. Progress lasts only on this page.
            </small>
          )}
        </section>
      </div>
      <footer>
        <ByGabLink />
        {!finished && (
          <button className="secondary" disabled={playing} onClick={next}>
            Next puzzle <ArrowRight size={16} />
          </button>
        )}
      </footer>
      <dialog
        aria-label={modal === "rumor" ? "The chismis" : "How to play"}
        ref={dialog}
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close();
        }}
      >
        <article>
          <button
            className="icon close"
            aria-label="Close"
            onClick={() => dialog.current?.close()}
          >
            <X />
          </button>
          {modal === "rumor" ? (
            <>
              <h2>The chismis</h2>
              <p lang="fil">“{story[0]}”</p>
              {finished && (
                <p className="payoff" lang="fil">
                  {story[1]}
                </p>
              )}
            </>
          ) : (
            <>
              <Tutorial />
              {phase === "result" && !result?.won && (
                <button
                  className="textBtn"
                  onClick={() => {
                    dialog.current?.close();
                    revealSolution();
                  }}
                >
                  Show one solution
                </button>
              )}
            </>
          )}
        </article>
      </dialog>
    </main>
  );
}
