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
  expect(result).toEqual({ sameId: true, name: seed.name, cards: 124, sections: 14,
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
  await expect(page.locator(".answer-sheet-card")).toHaveCount(123);
  for (const card of seed.cards.filter((card) => migration.newCardIds.includes(card.id))) {
    expect(card.backText).toContain("Source: Lecture");
    if (card.id !== "android-final-2026-assets-raw") expect(card.backText).not.toContain("Supplemental clarification");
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
  await expect(page.locator(".answer-sheet-back table")).toHaveCount(1);
  await expect(page.locator(".answer-sheet-back")).toContainText("assets → path; raw → R.raw ID");
  await expect(page.locator(".answer-sheet-back")).not.toContainText("Slide coverage gap");
  await expect(page.locator(".answer-sheet-back code.language-java")).toHaveCount(2);
  expect(await page.locator(".attribute-table-scroll").evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `test-results/assets-raw-${testInfo.project.name}.png`, fullPage: true });
  await page.getByLabel("Search questions and answers").fill("How is handling XML files different");
  await expect(page.locator(".answer-sheet-back li")).toHaveCount(2);
  await expect(page.locator(".answer-sheet-back pre")).toHaveCount(0);
  await expect(page.locator(".answer-sheet-back")).toContainText("regular files → read the contents; XML → parse the structure");
  await page.getByLabel("Search questions and answers").fill("Basic principles of RESTful web services");
  await expect(page.locator(".answer-sheet-back li")).toHaveCount(3);
  await expect(page.locator(".answer-sheet-back li strong")).toHaveText(["Resources:", "Representations:", "Application state:"]);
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
  expect(saved.sets[0].cards).toHaveLength(124);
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

function finalBeforeReminderCleanup() {
  const set = structuredClone(seed);
  set.studyContentVersion = 6;
  const oldReminders = oldSeed.cards.filter((card) => reminderIds.includes(card.id));
  const finalReminders = seed.sections.slice(8).map((section, i) => ({
    id: `android-final-2026-${["files", "database", "web", "development", "testing", "themes"][i]}-reading`,
    sectionId: section.id, frontText: `<p>${section.name}</p><p>Carefully review the slides on eLC</p>`, backText: "Reading reminder",
  }));
  set.cards.push(...structuredClone(oldReminders), ...finalReminders);
  // A repurposed former reminder is a real personal question and should stay.
  set.cards.find((card) => card.id === reminderIds[0]).frontText = "My Android practice question";
  set.cards.find((card) => card.id === reminderIds[0]).backText = "My personal answer";
  set.cards.push({ id: "custom-reading-reminder", frontText: "<p>Carefully <strong>review</strong> extra slides</p>", backText: "Reminder" });
  set.cards.find((card) => card.id.endsWith("-016")).backText = "My lifecycle notes";
  set.progress = Object.fromEntries(set.cards.map((card, i) => [card.id, ["green", "yellow", "red"][i % 3]]));
  set.studySectionId = seed.sections[8].id;
  return { sets: [set], activeSetId: set.id,
    installedStudySets: [seed.id, "vr-portfolio-1-fall-2026", "animal-behavior-exam-2-2026"] };
}

test("saved final removes only review reminders on refresh and keeps notes, ratings and the selected section", async ({ page }) => {
  const initial = finalBeforeReminderCleanup();
  await page.addInitScript(({ key, initial }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(initial));
  }, { key, initial });
  await page.goto("/#/learn");
  await expect(page.locator(".local-status")).toContainText("Saved on this device");
  await expect(page.getByLabel("Study section", { exact: true })).toHaveValue(`section:${seed.sections[8].id}`);
  await page.getByRole("button", { name: "Start studying", exact: true }).click();
  await expect(page.locator(".flashcard")).not.toContainText("Carefully review");
  await page.reload();
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).sets[0], key);
  const retained = initial.sets[0].cards.filter((card) => !/carefully\s+review/i.test(card.frontText.replace(/<[^>]*>/g, " ")));
  expect(saved.cards.map((card) => card.id)).toEqual(retained.map((card) => card.id));
  expect(saved.progress).toEqual(Object.fromEntries(retained.map((card) => [card.id, initial.sets[0].progress[card.id]])));
  expect(saved.cards).toHaveLength(124);
  expect(saved.studySectionId).toBe(seed.sections[8].id);
  expect(saved.cards.find((card) => card.id === reminderIds[0]).backText).toBe("My personal answer");
  expect(saved.cards.find((card) => card.id.endsWith("-016")).backText).toBe("My lifecycle notes");
});

test("reminder cleanup uploads once and reaches another device without resetting surviving ratings", async ({ page }) => {
  await page.goto("/");
  const result = await page.evaluate(async (initial) => {
    const { CloudSync } = await import("/src/lib/cloud-sync.js");
    const { normalizeState } = await import("/src/lib/model.js");
    const { withStudySets } = await import("/src/lib/study-sets.js");
    let row = { state: structuredClone(initial), version: 1 }, writes = 0;
    const client = {
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: structuredClone(row) }) }) }) }),
      rpc: async (_name, args) => {
        writes++; row = { state: structuredClone(args.next_state), version: row.version + 1 };
        return { data: structuredClone(row) };
      },
    };
    const cache = { getItem: () => null, setItem: () => {} };
    let first = normalizeState(structuredClone(initial));
    const one = new CloudSync({ client, userId: "user", getState: () => first,
      onState: (state) => { first = state; }, onStatus: () => {}, cache });
    await one.sync(); await one.sync();
    let second = withStudySets({ sets: [], activeSetId: null });
    const two = new CloudSync({ client, userId: "user", getState: () => second,
      onState: (state) => { second = state; }, onStatus: () => {}, cache });
    await two.sync(); one.stop(); two.stop();
    const saved = row.state.sets[0];
    return { writes, count: saved.cards.length, version: saved.studyContentVersion,
      reminders: saved.cards.filter((card) => /carefully\s+review/i.test(card.frontText.replace(/<[^>]*>/g, " "))).length,
      ratingsKept: saved.cards.every((card) => saved.progress[card.id] === initial.sets[0].progress[card.id]),
      sameCards: JSON.stringify(second.sets[0].cards) === JSON.stringify(saved.cards),
      sameRatings: JSON.stringify(second.sets[0].progress) === JSON.stringify(saved.progress),
      section: saved.studySectionId === initial.sets[0].studySectionId };
  }, finalBeforeReminderCleanup());
  expect(result).toEqual({ writes: 1, count: 124, version: 10, reminders: 0,
    ratingsKept: true, sameCards: true, sameRatings: true, section: true });
});

for (const [cardId, title, previousVersion] of [
  ["android-final-2026-assets-raw", "assets comparison", 7],
  ["android-final-2026-xml-files", "simple XML comparison", 8],
  ["android-final-2026-rest-principles", "three REST concepts", 9],
]) test(`${title} replaces the old answer once in saved and cloud sets while preserving edits and ratings`, async ({ page }) => {
  const originals = JSON.parse(readFileSync(new URL("../src/data/midterm-content-corrections.json", import.meta.url), "utf8"));
  await page.goto("/");
  const result = await page.evaluate(async ({ seed, previous, cardId, previousVersion }) => {
    const { normalizeState, sanitize } = await import("/src/lib/model.js");
    const { CloudSync } = await import("/src/lib/cloud-sync.js");
    const id = cardId;
    const old = structuredClone(seed);
    old.studyContentVersion = previousVersion;
    old.cards.find((card) => card.id === id).backText = previous;
    old.progress[id] = "green";
    old.studySectionId = old.sections[8].id;
    const initial = { sets: [old], activeSetId: old.id,
      installedStudySets: [old.id, "vr-portfolio-1-fall-2026", "animal-behavior-exam-2-2026"] };
    const edited = structuredClone(initial);
    edited.sets[0].cards.find((card) => card.id === id).backText = "My own explanation";
    const deleted = structuredClone(initial);
    deleted.sets[0].cards = deleted.sets[0].cards.filter((card) => card.id !== id);
    let row = { state: structuredClone(initial), version: 9 }, writes = 0;
    let local = normalizeState(structuredClone(initial));
    const once = JSON.stringify(local);
    const unchangedCards = local.sets[0].cards.filter((card) => card.id !== id).every((card) =>
      card.frontText === sanitize(old.cards.find((item) => item.id === card.id).frontText) &&
      card.backText === sanitize(old.cards.find((item) => item.id === card.id).backText));
    const client = {
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: structuredClone(row) }) }) }) }),
      rpc: async (_name, args) => { writes++; row = { state: structuredClone(args.next_state), version: row.version + 1 }; return { data: structuredClone(row) }; },
    };
    const sync = new CloudSync({ client, userId: "user", getState: () => local,
      onState: (state) => { local = state; }, onStatus: () => {}, cache: { getItem: () => null, setItem: () => {} } });
    const idempotent = once === JSON.stringify(normalizeState(local));
    await sync.sync(); await sync.sync(); sync.stop();
    const saved = row.state.sets[0];
    return { writes, idempotent, unchangedCards, count: saved.cards.length, section: saved.studySectionId === old.studySectionId,
      updated: saved.cards.find((card) => card.id === id).backText === sanitize(seed.cards.find((card) => card.id === id).backText),
      ratings: JSON.stringify(saved.progress) === JSON.stringify(old.progress),
      edited: normalizeState(edited).sets[0].cards.find((card) => card.id === id).backText,
      restored: normalizeState(deleted).sets[0].cards.some((card) => card.id === id) };
  }, { seed, previous: originals[cardId].backText, cardId, previousVersion });
  expect(result).toEqual({ writes: 1, idempotent: true, unchangedCards: true, count: 123, section: true,
    updated: true, ratings: true, edited: "My own explanation", restored: false });
});
