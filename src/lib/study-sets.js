import animalBehaviorExam2 from "../data/animal-behavior-exam-2.json";
import portfolio from "../data/vr-portfolio-1.json";
import { normalizeState } from "./model";
import { withMidtermSet } from "./midterm";

export const PORTFOLIO_SET_ID = portfolio.id;

// Installation is additive and one-time. Preserve existing deck edits,
// section assignments, ratings, active selection and deliberate deletions.
function withBundledSet(state, deck) {
  const installed = state.installedStudySets || [];
  if (installed.includes(deck.id)) return state;
  const exists = state.sets.some((set) => set.id === deck.id);
  return normalizeState({
    ...state,
    sets: exists ? state.sets : [...state.sets, structuredClone(deck)],
    activeSetId: state.activeSetId || deck.id,
    installedStudySets: [...installed, deck.id],
  });
}

export function withPortfolioSet(state) {
  return withBundledSet(state, portfolio);
}

export function withStudySets(state) {
  return withBundledSet(withPortfolioSet(withMidtermSet(state)), animalBehaviorExam2);
}
