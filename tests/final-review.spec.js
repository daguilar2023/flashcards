import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

const seed = JSON.parse(readFileSync(new URL("../src/data/android-midterm.json", import.meta.url), "utf8"));
const oldSeed = JSON.parse(readFileSync(new URL("./fixtures/android-midterm-v5.json", import.meta.url), "utf8"));
const migration = JSON.parse(readFileSync(new URL("../src/data/final-review-migration.json", import.meta.url), "utf8"));
const key = "flashcards_app_v1";
const reminderIds = [1, 7, 13, 20, 28, 52, 68, 75].map((n) => `android-midterm-2026-${String(n).padStart(3, "0")}`);

function studiedMidterm() {
  const old = structuredClone(oldSeed);
  old.cards = old.cards.filter((card) => !reminderIds.includes(card.id));
  old.progress = Object.fromEntries(old.cards.map((card, i) => [card.id, ["green", "yellow", "red"][i % 3]]));
  old.cards.find((card) => card.id.endsWith("-016")).backText = "My lifecycle notes";
  old.cards.find((card) => card.id.endsWith("-061")).sectionId = "";
  old.cards.push({ id: "personal-extra", frontText: "My extra question", backText: "My extra answer", sectionId: "" });
  old.progress["personal-extra"] = "green";
  return { sets: [old, { id: "unrelated", name: "Unrelated study set", color: "blue", cards: [
    { id: "unrelated-card", frontText: "Separate question", backText: "Separate answer" },
  ], progress: { "unrelated-card": "yellow" } }], activeSetId: old.id,
  installedStudySets: [old.id, "vr-portfolio-1-fall-2026", "animal-behavior-exam-2-2026"] };
}

test("the actual midterm upgrades in place once, preserves ratings and edits, and does not restore deletions", async ({ page }) => {
  await page.goto("/");
  const result = await page.evaluate(async ({ initial, seed, migration, reminderIds }) => {
    const { normalizeState } = await import("/src/lib/model.js");
    const initialSet = initial.sets[0];
    const state = normalizeState(initial);
    const set = state.sets[0];
    const ratingsPreserved = initialSet.cards.filter((card) => !migration.retiredCardIds.includes(card.id))
      .every((card) => set.progress[card.id] === initialSet.progress[card.id]);
    const addedRed = migration.newCardIds.every((id) => set.progress[id] === "red");
    const dtdBeforeNamespaces = set.cards.findIndex((card) => card.id.endsWith("xml-dtd")) < set.cards.findIndex((card) => card.id.endsWith("-025"));
    const dpBeforeSp = set.cards.findIndex((card) => card.id.endsWith("dp-inches")) < set.cards.findIndex((card) => card.id.endsWith("-035"));
    const afterOnce = JSON.stringify(state);
    const afterTwice = JSON.stringify(normalizeState(state));
    // New-card deletion and a later custom rename must survive subsequent loads.
    const removedNew = migration.newCardIds[0];
    set.cards = set.cards.filter((card) => card.id !== removedNew);
    set.name = "My final study plan";
    const later = normalizeState(state).sets[0];
    return { sameId: set.id === seed.id, name: JSON.parse(afterOnce).sets[0].name,
      cards: JSON.parse(afterOnce).sets[0].cards.length, sections: set.sections.length,
      ratingsPreserved, addedRed, idempotent: afterOnce === afterTwice,
      notes: set.cards.find((card) => card.id.endsWith("-016")).backText,
      unassigned: set.cards.find((card) => card.id.endsWith("-061")).sectionId,
      extra: set.progress["personal-extra"], unrelated: state.sets[1].progress["unrelated-card"],
      retired: migration.retiredCardIds.some((id) => set.cards.some((card) => card.id === id)),
      restoredReminders: reminderIds.some((id) => set.cards.some((card) => card.id === id)),
      restoredNew: later.cards.some((card) => card.id === removedNew), laterName: later.name,
      dtdBeforeNamespaces, dpBeforeSp,
      notDuplicated: state.sets.filter((item) => item.id === seed.id).length === 1 };
  }, { initial: studiedMidterm(), seed, migration, reminderIds });
  expect(result).toEqual({ sameId: true, name: seed.name, cards: 130, sections: 14,
    ratingsPreserved: true, addedRed: true, idempotent: true, notes: "My lifecycle notes", unassigned: "",
    extra: "green", unrelated: "yellow", retired: false, restoredReminders: false,
    restoredNew: false, laterName: "My final study plan", dtdBeforeNamespaces: true, dpBeforeSp: true, notDuplicated: true });
});

test("cloud upgrades reach a second device and concurrent ratings preserve both devices' changes", async ({ page }) => {
  await page.goto("/");
  const result = await page.evaluate(async ({ initial, seed, migration }) => {
    const { normalizeState } = await import("/src/lib/model.js");
    const { withStudySets } = await import("/src/lib/study-sets.js");
    const { CloudSync } = await import("/src/lib/cloud-sync.js");
    let row = { state: initial, version: 10 }, writes = 0;
    const client = {
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: structuredClone(row) }) }) }) }),
      rpc: async (_name, args) => {
        if (args.expected_version !== row.version) return { error: { code: "40001" } };
        writes++; row = { state: structuredClone(args.next_state), version: row.version + 1 };
        return { data: structuredClone(row) };
      },
    };
    const cache = () => { const data = new Map(); return { getItem: (key) => data.get(key), setItem: (key, val) => data.set(key, val) }; };
    let first = normalizeState(structuredClone(initial));
    const one = new CloudSync({ client, userId: "user", getState: () => first, onState: (state) => { first = state; }, onStatus: () => {}, cache: cache() });
    await one.sync(); await one.sync();
    const upgradeWrites = writes;
    let second = withStudySets({ sets: [], activeSetId: null });
    const two = new CloudSync({ client, userId: "user", getState: () => second, onState: (state) => { second = state; }, onStatus: () => {}, cache: cache() });
    await two.sync();
    const downloadWrites = writes - upgradeWrites;
    const downloaded = second.sets.find((set) => set.id === seed.id);
    const firstSet = first.sets.find((set) => set.id === seed.id);
    firstSet.progress["android-midterm-2026-002"] = "yellow";
    downloaded.progress["android-midterm-2026-003"] = "green";
    await Promise.all([one.sync(), two.sync()]);
    await one.sync(); await two.sync(); one.stop(); two.stop();
    const saved = row.state.sets.find((set) => set.id === seed.id);
    return { upgradeWrites, downloadWrites, name: downloaded.name, sections: downloaded.sections.length,
      copies: row.state.sets.filter((set) => set.id === seed.id).length,
      firstRating: saved.progress["android-midterm-2026-002"], secondRating: saved.progress["android-midterm-2026-003"],
      newRed: migration.newCardIds.every((id) => saved.progress[id] === "red"),
      sameRatings: JSON.stringify(first.sets.find((set) => set.id === seed.id).progress) === JSON.stringify(second.sets.find((set) => set.id === seed.id).progress),
      notes: saved.cards.find((card) => card.id.endsWith("-016")).backText };
  }, { initial: studiedMidterm(), seed, migration });
  expect(result).toEqual({ upgradeWrites: 1, downloadWrites: 0, name: seed.name, sections: 14, copies: 1,
    firstRating: "yellow", secondRating: "green", newRed: true, sameRatings: true, notes: "My lifecycle notes" });
});

test("all new final cards render readable sources, tables and code on desktop and phone", async ({ page }, testInfo) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/#/browse");
  await page.getByRole("button", { name: "All questions & answers", exact: true }).click();
  await expect(page.locator(".answer-sheet-card")).toHaveCount(137);
  for (const card of seed.cards.filter((card) => migration.newCardIds.includes(card.id))) {
    expect(card.backText).toContain("Source: Lecture");
    expect(card.backText).not.toContain("Supplemental explanation");
  }
  await page.getByLabel("Search questions and answers").fill("4 forms of SQL queries");
  await expect(page.locator(".answer-sheet-card")).toHaveCount(1);
  await expect(page.locator("code.language-sql .token.keyword").first()).toBeVisible();
  await expect(page.locator(".answer-sheet-back")).toContainText("Without WHERE");
  expect(await page.locator(".attribute-table-scroll").evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `test-results/final-sql-${testInfo.project.name}.png`, fullPage: true });
  await page.getByLabel("Search questions and answers").fill("Explain what these common theme/style attributes");
  await expect(page.locator(".answer-sheet-back table")).toHaveCount(1);
  await expect(page.locator(".answer-sheet-back")).toContainText("colorControlHighlight");
  expect(await page.locator(".attribute-table-scroll").evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `test-results/final-theme-table-${testInfo.project.name}.png`, fullPage: true });
  await page.getByLabel("Search questions and answers").fill("difference between assets and raw resources");
  await expect(page.locator(".answer-sheet-back")).toContainText("Slide coverage gap");
  await page.getByLabel("Search questions and answers").fill("Understand the JSON notation");
  const json = await page.locator("code.language-json").textContent();
  expect(JSON.parse(json)).toHaveLength(2);
  expect(errors).toEqual([]);
});

test("saved old local progress loads the final and survives refresh and export", async ({ page }, testInfo) => {
  await page.addInitScript(({ key, initial }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(initial));
  }, { key, initial: studiedMidterm() });
  await page.goto("/");
  await expect(page.locator(".deck-card").getByRole("button", { name: seed.name, exact: true })).toBeVisible();
  await expect(page.locator(".local-status")).toContainText("Saved on this device");
  await page.reload();
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), key);
  expect(saved.sets[0].cards).toHaveLength(130);
  expect(saved.sets[0].progress["personal-extra"]).toBe("green");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export backup", exact: true }).click();
  const exported = JSON.parse(readFileSync(await (await download).path(), "utf8"));
  expect(exported.sets[0].id).toBe(oldSeed.id);
  expect(exported.sets[0].name).toBe(seed.name);
  expect(exported.sets[0].sections).toHaveLength(14);
  expect(exported.sets[0].progress).toEqual(saved.sets[0].progress);
  await page.screenshot({ path: `test-results/final-library-${testInfo.project.name}.png`, fullPage: true });
});
