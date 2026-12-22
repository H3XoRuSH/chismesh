import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { saveKey, streakKey, restorePuzzle } from "../lib/session.ts";
import {
  solve,
  simulate,
  ids,
  nameOf,
  friends,
  canStart,
} from "../lib/game.ts";
import { portraitPosition, tile } from "../lib/portraits.ts";

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
});
const url = process.env.BASE_URL || "http://127.0.0.1:3000";
const errors = [];
try {
  const p = await browser.newPage({
    viewport: { width: 320, height: 740 },
    timezoneId: "America/New_York",
    reducedMotion: "reduce",
  });
  p.on("pageerror", (err) => errors.push(err.message));
  p.setDefaultTimeout(5000);
  const button = (name) => p.getByRole("button", { name, exact: true });
  const person = (i) => p.locator('[data-person="' + i + '"]');
  const action = () => p.locator(".actions .primary");
  await p.clock.setFixedTime(new Date("2026-12-16T15:50Z"));
  // Check the first paint independently of how quickly the app scripts load.
  const initial = await browser.newPage({ javaScriptEnabled: false });
  await initial.goto(url);
  assert.equal(
    await initial.getByRole("status").innerText(),
    "Loading the chismis…",
  );
  for (const width of [1920, 320]) {
    await initial.setViewportSize({ width, height: 740 });
    const rect = await initial.locator(".loading").boundingBox();
    assert.ok(Math.abs(rect.y + rect.height / 2 - 370) <= 1);
    for (const item of ["heading", "status"]) {
      const box = await initial.getByRole(item).boundingBox();
      assert.ok(Math.abs(box.x + box.width / 2 - width / 2) <= 1);
      assert.equal(
        await initial
          .getByRole(item)
          .evaluate((el) => getComputedStyle(el).textAlign),
        "center",
      );
    }
  }
  await initial.close();
  const portraitRequests = [];
  p.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.endsWith("/portraits.svg") || path.includes("/fluent/"))
      portraitRequests.push(path);
  });
  const sheet = Promise.withResolvers();
  await p.route(
    "**/portraits.svg",
    async (route) => {
      await sheet.promise;
      await route.continue();
    },
    { times: 1 },
  );
  await p.goto(url, { waitUntil: "domcontentloaded" });
  await p.waitForFunction((key) => localStorage.getItem(key), saveKey);
  assert.ok(await p.locator(".loading").isVisible());
  assert.equal(await p.locator(".person").count(), 0);
  sheet.resolve();
  await person(0).waitFor();
  assert.ok(await p.locator(".loading").isHidden());
  assert.deepEqual(portraitRequests, ["/portraits.svg"]);
  const saveData = () =>
    p.evaluate((key) => localStorage.getItem(key), saveKey);
  assert.equal(await p.title(), "ChisMesh");
  assert.equal(await p.locator("h1").innerText(), "ChisMesh");
  const clean = await saveData();
  const board = restorePuzzle(clean).board;
  async function checkCast(board) {
    assert.equal(await p.locator(".map .person").count(), 16);
    assert.equal(
      await p.getByRole("button", { name: /^(map|list) view$/i }).count(),
      0,
    );
    const labelsOnMap = await p
      .locator(".map .person")
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("aria-label")),
      );
    for (const i of ids) {
      const contacts = friends(board, i).map((j) => nameOf(board, j));
      const expected =
        i === board.keeper || !contacts.length
          ? "Doesn’t pass it on"
          : "Tells " + contacts.join(", ");
      assert.ok(labelsOnMap[i].endsWith(expected));
    }
    const labels = ids.map((i) => nameOf(board, i));
    assert.equal(new Set(labels).size, 16);
    assert.deepEqual(await p.locator(".person .tag").allTextContents(), labels);
    const faces = await p
      .locator(".person .face image")
      .evaluateAll((images) =>
        images.map((img) => [
          img.getAttribute("href"),
          img.parentElement.getAttribute("viewBox"),
        ]),
      );
    assert.deepEqual(
      faces,
      board.cast.map((id) => {
        const { x, y } = portraitPosition(id);
        return ["/portraits.svg", `${x} ${y} ${tile} ${tile}`];
      }),
    );
  }
  await checkCast(board);
  const resetFixture = () =>
    p.evaluate(
      ([key, data]) => localStorage.setItem(key, data),
      [saveKey, clean],
    );
  const wins = solve(board).wins;
  const eligible = ids.filter((i) => canStart(board, i));
  const losses = eligible.flatMap((i) =>
    eligible
      .filter((j) => i < j && !simulate(board, [i, j]).won)
      .map((j) => [i, j]),
  );
  async function pick(pair) {
    for (const item of (await p.locator(".picked").all()).reverse())
      await item.click();
    for (const i of pair) await person(i).click();
  }
  for (const width of [320, 360, 390, 768, 812, 1024, 1440]) {
    await p.setViewportSize({ width, height: 800 });
    assert.equal(await p.locator("header > :not(h1, nav)").count(), 0);
    assert.equal(await p.locator("header .kofi").count(), 0);
    const support = p.getByRole("link", { name: "Support on Ko-fi" });
    if (width > 800) {
      assert.equal(await support.count(), 1);
      assert.equal(
        await support.getAttribute("href"),
        "https://ko-fi.com/gabsamonte",
      );
    } else {
      assert.equal(await support.count(), 0);
    }
    assert.ok(
      await p.evaluate(
        () =>
          document.body.scrollWidth <= window.innerWidth &&
          [...document.querySelectorAll(".person")].every(
            (el) => el.offsetWidth >= 44 && el.offsetHeight >= 44,
          ),
      ),
    );
  }
  await p.setViewportSize({ width: 320, height: 760 });
  await p.evaluate(() =>
    Promise.all([...document.images].map((i) => i.decode())),
  );
  await button("How to play").click();
  assert.doesNotMatch(
    await p.getByRole("dialog").innerText(),
    /Latecomer|Skeptic|Mag-BFF/,
  );
  await button("Play round 1").click();
  await p.keyboard.press("Escape");
  await person(eligible[1]).press("Enter");
  await p.reload();
  await person(eligible[1]).waitFor();
  assert.equal(await person(eligible[1]).getAttribute("aria-pressed"), "true");
  await checkCast(board);
  const normalSave = await saveData();
  const settings = p.getByRole("dialog", { name: "Settings" });
  const sound = settings.getByRole("switch", { name: "Sound" });
  assert.ok(await button("Expert").isHidden());
  await button("Settings").click();
  const mobileSupport = settings.getByRole("link", {
    name: "Support on Ko-fi",
  });
  assert.equal(await mobileSupport.count(), 1);
  assert.equal(
    await mobileSupport.getAttribute("href"),
    "https://ko-fi.com/gabsamonte",
  );
  assert.equal(await sound.getAttribute("aria-checked"), "true");
  await sound.click();
  assert.equal(await sound.getAttribute("aria-checked"), "false");
  await button("Expert").click();
  await p
    .locator('.difficulty [aria-pressed="true"]', { hasText: "Expert" })
    .waitFor();
  await p.keyboard.press("Escape");
  await settings.waitFor({ state: "hidden" });
  assert.equal(
    await button("Settings").evaluate((el) => document.activeElement === el),
    true,
  );
  const expert = restorePuzzle(await saveData()).board;
  assert.equal(solve(expert).wins.length, 1);
  assert.equal(await p.locator(".rules div").count(), 2);
  await person(ids.find((i) => canStart(expert, i))).click();
  const expertSave = await saveData();
  await p.reload();
  await button("Settings").click();
  assert.equal(await sound.getAttribute("aria-checked"), "false");
  await sound.click();
  assert.equal(await sound.getAttribute("aria-checked"), "true");
  assert.equal(await button("Expert").getAttribute("aria-pressed"), "true");
  await button("Normal").click();
  assert.equal(await saveData(), normalSave);
  await button("Expert").click();
  assert.equal(await saveData(), expertSave);
  await button("Normal").click();
  await button("Close").click();
  await pick(losses[0]);
  await action().click();
  await button("Try again").waitFor();
  assert.equal(await person(3).getAttribute("aria-disabled"), "true");
  await button("Try again").click();
  await pick(losses[0].toReversed());
  assert.ok(await action().isDisabled());
  await pick(wins[0]);
  await action().click();
  assert.equal(await p.locator(".travel").count(), 0);
  async function checkWin() {
    await p.getByRole("heading", { name: "Kalat na!" }).waitFor();
    assert.equal(
      await p
        .getByRole("button", { name: /share|copy result|history|replay/i })
        .count(),
      0,
    );
    assert.equal(await action().innerText(), "Next puzzle");
  }
  await checkWin();
  assert.equal(await p.locator(".streak").innerText(), "1");
  await p.reload();
  await checkWin();
  assert.equal(await p.locator(".streak").innerText(), "1");
  const requestsBeforeNext = portraitRequests.length;
  await button("Next puzzle").click();
  assert.equal(JSON.parse(await saveData()).number, 2);
  await p.getByRole("heading", { name: "Pick two neighbors" }).waitFor();
  assert.equal(await p.locator(".streak").innerText(), "1");
  // Skipping after making a pick resets the streak, and Undo restores it.
  const nextBoard = restorePuzzle(await saveData()).board;
  await person(ids.find((i) => canStart(nextBoard, i))).click();
  await button("Next puzzle").click();
  assert.equal(await p.locator(".streak").innerText(), "0");
  await button("Undo").click();
  assert.equal(await p.locator(".streak").innerText(), "1");
  await checkCast(nextBoard);
  assert.equal(portraitRequests.length, requestsBeforeNext);
  await resetFixture();
  await p.reload();
  await person(0).waitFor();
  assert.ok(await button("History").isHidden());
  for (let i = 0; i < 5; i++) {
    await pick(losses[i]);
    await action().click();
    await button("Try again").waitFor();
    assert.doesNotMatch(
      await p.locator("main").innerText(),
      /tries left|try left|attempts \(/i,
    );
    if (i === 2 || i === 4) {
      await p.reload();
      await button("Try again").waitFor();
      assert.equal(JSON.parse(await saveData()).attempts.length, i + 1);
    }
    if (i < 4) await button("Try again").click();
  }
  const beforePreview = await saveData();
  assert.equal(
    await p.getByRole("button", { name: /history|replay/i }).count(),
    0,
  );
  await button("How to play").click();
  await button("Show one solution").click();
  await button("Back to my result").waitFor();
  assert.equal(await p.locator(".streak").innerText(), "0");
  assert.ok(await button("Share result").isHidden());
  assert.equal(await saveData(), beforePreview);
  await button("Back to my result").click();
  await button("Try again").click();
  await pick(wins[0]);
  await action().click();
  await checkWin();
  assert.equal(await p.locator(".streak").innerText(), "0");
  assert.equal(JSON.parse(await saveData()).attempts.length, 6);
  await button("Next puzzle").click();
  assert.equal(JSON.parse(await saveData()).number, 2);
  await resetFixture();
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await p.reload();
  await person(0).waitFor();
  await pick(losses[0]);
  await action().click();
  await button("Skip animation").waitFor();
  // Check each wave during the original spread.
  const original = await saveData();
  const expected = simulate(board, losses[0]);
  for (let wave = 1; wave <= expected.turns; wave++) {
    await p
      .getByRole("heading", { name: "Round " + wave + " of " + expected.turns })
      .waitFor();
    await p.waitForFunction(() => {
      const t = Number(
        document.querySelector(".layout").style.getPropertyValue("--progress"),
      );
      return t > 0.15 && t < 0.85;
    });
    assert.equal(
      await p.locator(".informed").count(),
      expected.heard.filter((t) => t >= 0 && t < wave).length,
    );
    if (expected.heard.includes(wave)) {
      const trail = p.locator(".trail").first();
      assert.ok((await p.locator(".travel").count()) > 0);
      assert.notEqual(
        await p
          .locator(".travel")
          .first()
          .evaluate((el) => getComputedStyle(el).display),
        "none",
      );
      const offset = await trail.evaluate((el) =>
        parseFloat(
          getComputedStyle(el).strokeDashoffset.replace(/^calc\(/, ""),
        ),
      );
      assert.ok(offset > 0 && offset < 1);
    }
  }
  await button("Try again").waitFor();
  assert.equal(
    await p.locator(".informed").count(),
    expected.reach + Number(expected.leaked),
  );
  assert.equal(
    await p.getByRole("button", { name: /history|replay/i }).count(),
    0,
  );
  assert.equal(await p.locator(".travel").count(), 0);
  assert.equal(await saveData(), original);
  assert.equal(JSON.parse(original).attempts.length, 1);
  await button("Try again").click();
  await pick(losses[1]);
  await p.clock.setFixedTime(new Date("2026-12-16T16:01Z"));
  await p.reload();
  await person(0).waitFor();
  assert.equal(await p.locator(".picked").count(), 2);
  await action().click();
  await button("Skip animation").click();
  await button("Try again").waitFor();
  assert.equal(JSON.parse(await saveData()).attempts.length, 2);
  await button("Try again").click();
  await pick(losses[2]);
  await action().click();
  await button("Skip animation").waitFor();
  await p.reload();
  await button("Try again").waitFor();
  assert.equal(JSON.parse(await saveData()).attempts.length, 3);
  await p.emulateMedia({ reducedMotion: "reduce" });
  for (let i = 2; i <= 10; i++) {
    await button("Next puzzle").click();
    await p.getByRole("heading", { name: "Pick two neighbors" }).waitFor();
    const record = await saveData();
    const session = restorePuzzle(record);
    assert.equal(session.progress.number, i);
    await checkCast(session.board);
    assert.equal(
      await p.locator(".rules div").count(),
      {
        Classic: 0,
        Keeper: 1,
        Slow: 1,
        "One-way": 1,
        Mixed: 3,
        Surprise: 1,
        Latecomer: 1,
        Skeptic: 1,
        "Mag-BFF": 1,
      }[session.progress.mode],
    );
    assert.equal(await p.locator(".picked").count(), 0);
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await pick(solve(session.board).wins[0]);
    await action().click();
    await checkWin();
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  for (const mode of ["Latecomer", "Skeptic", "Mag-BFF"]) {
    const data = JSON.stringify({ ...JSON.parse(clean), mode, seed: 11 });
    const { board: b } = restorePuzzle(data);
    await p.evaluate(
      ([key, newValue]) => {
        localStorage.setItem(key, newValue);
        window.dispatchEvent(new StorageEvent("storage", { key, newValue }));
      },
      [saveKey, data],
    );
    await p.getByRole("heading", { name: "Pick two neighbors" }).waitFor();
    assert.equal(await p.locator(".role").count(), b.bff ? 2 : 1);
    if (!b.bff)
      assert.equal(
        await person(b.skeptic ?? b.latecomer).getAttribute("aria-disabled"),
        "true",
      );
    const legal = ids.filter((i) => canStart(b, i));
    const invalid = legal
      .flatMap((i) => legal.filter((j) => i < j).map((j) => [i, j]))
      .find((pair) => {
        const r = simulate(b, pair);
        if (mode === "Skeptic")
          return r.firstReport > 0 && r.missed.includes(b.skeptic);
        return (r.early || r.apart) && !r.missed.length;
      });
    assert.ok(invalid);
    await pick(invalid);
    await action().click();
    await button("Try again").waitFor();
    if (mode === "Skeptic")
      assert.equal(await person(b.skeptic).locator(".badge").innerText(), "½");
    else
      assert.match(
        await p.locator(".controls h2").innerText(),
        /too soon|out of sync/,
      );
    await button("Try again").click();
    await pick(solve(b).wins[0]);
    await action().click();
    await checkWin();
  }
  if (process.env.WORKBENCH) {
    await p.goto(url + "/workbench/");
    await button("Generate").click();
    await button("Export approved board").waitFor();
    await p.getByLabel("Edit links").check();
    await person(0).click();
    await person(eligible[1]).click();
    await p.getByLabel("Edit links").uncheck();
    await button("Load current puzzle").click();
    assert.equal(
      await p.getByLabel("Mode").inputValue(),
      restorePuzzle(await saveData()).progress.mode,
    );
  }
  // A long rumor plus three special rules is the tallest starting screen.
  const phone = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 320, height: 568 },
  });
  const fixture = {
    ...JSON.parse(clean),
    seed: 50,
    mode: "Mixed",
    storyOffset: 0,
  };
  const mixed = restorePuzzle(JSON.stringify(fixture)).board;
  const misses = ids
    .flatMap((i) =>
      ids
        .filter((j) => i < j && !simulate(mixed, [i, j]).won)
        .map((j) => [i, j]),
    )
    .slice(0, 3);
  await phone.addInitScript(
    ([key, data, sKey]) => {
      localStorage.setItem(key, data);
      localStorage.setItem(sKey, JSON.stringify({ Normal: 12, Expert: 0 }));
    },
    [saveKey, JSON.stringify(fixture), streakKey],
  );
  await phone.goto(url);
  await phone.locator(".rules div").nth(2).waitFor();
  await phone.evaluate(() => document.fonts.ready);
  await phone
    .getByRole("button", { name: "Read the chismis", exact: true })
    .tap();
  await phone
    .getByRole("dialog")
    .getByText(/Tita Baby/)
    .waitFor();
  await phone.getByRole("button", { name: "Close" }).tap();

  async function checkPhoneLayout() {
    for (const [width, height] of [
      [320, 568],
      [360, 640],
      [375, 667],
      [390, 844],
      [412, 915],
      [430, 932],
      [568, 320],
      [667, 375],
      [844, 390],
    ]) {
      await phone.setViewportSize({ width, height });
      const geometry = await phone.evaluate(() => {
        const doc = document.documentElement;
        const buttons = [
          ...document.querySelectorAll(".game button, .game .kofi"),
        ].filter((b) => b.getClientRects().length);
        return {
          overflow: [
            doc.scrollWidth - innerWidth,
            doc.scrollHeight - innerHeight,
          ],
          clipped: buttons
            .filter((button) => {
              const rect = button.getBoundingClientRect();
              return (
                rect.top < -0.5 ||
                rect.left < -0.5 ||
                rect.bottom > innerHeight + 0.5 ||
                rect.right > innerWidth + 0.5 ||
                rect.height < 43.99 ||
                rect.width < 43.99
              );
            })
            .map((b) => b.className),
        };
      });
      assert.deepEqual(
        geometry,
        { overflow: [0, 0], clipped: [] },
        width + "x" + height + " game layout",
      );
    }
  }
  await checkPhoneLayout();
  async function showPhoneResult(attempts) {
    await phone.evaluate(
      ([key, data]) => {
        window.dispatchEvent(
          new StorageEvent("storage", { key, newValue: JSON.stringify(data) }),
        );
      },
      [
        saveKey,
        { ...fixture, attempts, chosen: attempts.at(-1), editing: false },
      ],
    );
  }
  await showPhoneResult(misses);
  await phone.getByRole("button", { name: "Try again" }).waitFor();
  await checkPhoneLayout();
  await showPhoneResult([...misses, solve(mixed).wins[0]]);
  await phone.getByRole("heading", { name: "Kalat na!" }).waitFor();
  await checkPhoneLayout();
  await phone.close();
  const privatePage = await browser.newPage();
  await privatePage.route("**/portraits.svg", (route) => route.abort());
  await privatePage.addInitScript(() =>
    Object.defineProperty(window, "localStorage", {
      get() {
        throw Error("Unavailable");
      },
    }),
  );
  await privatePage.goto(url);
  await privatePage.getByText(/Storage unavailable/).waitFor({ timeout: 5000 });
  assert.equal(await privatePage.locator(".face text").count(), 16);
  const oldMap = await privatePage.locator(".map").elementHandle();
  await privatePage.getByRole("button", { name: "Next puzzle" }).click();
  await privatePage.waitForFunction((el) => !el.isConnected, oldMap, {
    timeout: 5000,
  });
  await privatePage
    .getByRole("heading", { name: "Pick two neighbors" })
    .waitFor({ timeout: 5000 });
  await privatePage.close();
  assert.deepEqual(errors, []);
  console.log("Browser checks passed.");
} finally {
  await browser.close();
}
