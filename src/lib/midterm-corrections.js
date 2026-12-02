import midterm from "../data/android-midterm.json";
import originals from "../data/midterm-content-corrections.json";
import finalMigration from "../data/final-review-migration.json";
import DOMPurify from "dompurify";

// Repair only unchanged bundled text. Personal edits, removed cards, section
// assignments, and color ratings remain part of the student's saved workspace.
// Version 7 also removes reading-reminder cards, as requested by the student.
export function correctMidtermContent(set) {
  if (set.id !== midterm.id) return set;
  const migrateFinal = !(set.studyContentVersion >= finalMigration.version);
  let corrected = set;
  if (!(set.studyContentVersion >= midterm.studyContentVersion)) corrected = {
    ...set, studyContentVersion: midterm.studyContentVersion,
    cards: set.cards.map((card) => {
      const old = originals[card.id];
      if (!old) return card;
      const replacement = midterm.cards.find((item) => item.id === card.id);
      if (!replacement) return card;
      const corrected = { ...card };
      for (const field of ["frontText", "backText"]) {
        const previous = Array.isArray(old[field]) ? old[field] : [old[field]];
        // Storage sanitizes HTML (including entities in code). Match equivalent
        // bundled HTML too, while leaving genuinely edited fields alone.
        if (previous.some((text) => typeof text === "string" &&
          DOMPurify.sanitize(text) === DOMPurify.sanitize(card[field]))) {
          corrected[field] = replacement[field];
        }
      }
      return corrected;
    }),
  };
  if (!corrected.layoutPracticeVersion) {
    const ids = new Set(corrected.cards.map((card) => card.id));
    const additions = midterm.cards.filter((card) => card.practiceExercise && !ids.has(card.id));
    const anchor = corrected.cards.findIndex((card) => card.id === "android-midterm-2026-060");
    const cards = [...corrected.cards];
    // A deleted anchor must not recreate a topic the student removed.
    if (anchor >= 0) cards.splice(anchor + 1, 0, ...structuredClone(additions));
    corrected = { ...corrected, cards, layoutPracticeVersion: 1,
      progress: { ...corrected.progress,
        ...Object.fromEntries((anchor >= 0 ? additions : []).map((card) => [card.id, "red"])),
      },
    };
  }
  if (migrateFinal) {
    const retired = new Set(finalMigration.retiredCardIds);
    const cards = corrected.cards.filter((card) => !retired.has(card.id)).map((card) => {
      // Very old backups predate sections; existing explicit assignments and
      // intentional unassignment remain unchanged.
      if (set.sectionSchemaVersion || card.sectionId != null) return card;
      const original = midterm.cards.find((item) => item.id === card.id);
      const sectionId = original?.sectionId || midterm.sections.find((section) => section.name === card.topic)?.id;
      return sectionId ? { ...card, sectionId } : card;
    });
    const ids = new Set(cards.map((card) => card.id));
    const added = new Set();
    for (const id of finalMigration.newCardIds) {
      if (ids.has(id)) continue;
      const index = midterm.cards.findIndex((card) => card.id === id);
      const nextId = midterm.cards.slice(index + 1).find((card) => ids.has(card.id))?.id;
      const at = nextId ? cards.findIndex((card) => card.id === nextId) : cards.length;
      cards.splice(at, 0, structuredClone(midterm.cards[index]));
      ids.add(id);
      added.add(id);
    }
    const sections = set.sections ? [...set.sections] : structuredClone(midterm.sections);
    // Append the six new review sections without recreating removed old ones or
    // changing section names/order customized by the student.
    for (const section of midterm.sections.slice(8)) {
      if (!sections.some((item) => item.id === section.id)) sections.push({ ...section });
    }
    corrected = { ...corrected, name: midterm.name, cards, sections,
      sectionSchemaVersion: 2,
      progress: Object.fromEntries(cards.map((card) => [card.id,
        added.has(card.id) ? "red" : set.progress?.[card.id] || "red",
      ])),
    };
  }
  if (!(set.studyContentVersion >= 7)) {
    const cards = corrected.cards.filter((card) => !/\bcarefully\s+review\b/i.test(
      (card.frontText || "").replace(/<[^>]*>/g, " "),
    ));
    corrected = { ...corrected, cards,
      progress: Object.fromEntries(cards.map((card) => [card.id, corrected.progress?.[card.id] || "red"])),
    };
  }
  return corrected;
}
