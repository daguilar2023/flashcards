# Flashcards — Make it stick

A local-first React app for creating flashcard sets, browsing questions and answers, and practicing at your own pace.

**Live app:** https://daguilar2023.github.io/flashcards/

GitHub Pages and the Supabase database are configured. Choose **Sync devices → Create an account**, confirm your email, and sign in with that same account on your phone and computer. The seeded Mobile Software Engineering final review set is already included.

## Run locally

Requires Node.js 20.19+ or 22.12+.

```sh
cd flashcards # from the parent Flashcard folder
npm install
npm run dev -- --host 127.0.0.1
```

Open the URL printed by Vite, usually http://127.0.0.1:5173. Use the same browser and address each time: browser storage is specific to an origin.

## What's included

- Responsive library dashboard, searchable sets, and color customization.
- Card editor with formatted text, lists, images up to 5 MB, and code blocks.
- Browse cards without changing study progress.
- Switch Browse to **All questions & answers** to read full fronts and backs together, search them, or open any card for editing.
- Ordered or random study, three confidence piles, saved progress, and undo for the last rating.
- **Restart study** resets every card in the current set to red and starts again. Resets sync across devices.
- Optional sections can be added, renamed, reordered, or removed in the Card editor. Each card can belong to a section or have no section. Removing a section keeps its cards and offers Undo.
- **Study section** lets you jump directly to any section using the picker or the clickable Section progress list. It studies only that section and remembers the choice per set across reloads and syncing. Switching sections keeps all ratings. Completed sections open for green-card review. Unsectioned cards can also be selected.
- With **All sections** selected, ordered study stays in the earliest unfinished section: review its red cards, then yellow cards, until every card is green before continuing. Unsectioned cards come last. Random study mixes unfinished cards within the selected section, or across the whole set when All sections is selected. Green reviews mastered cards within the same scope. Yellow cards stay yellow or move to green. The restart button resets the whole set and is explicitly labeled **Restart entire set** when a section is selected.
- Space to flip; 1, 2, and 3 to rate after revealing an answer. Shortcuts pause while typing in a field or using a dialog.
- Unfinished card drafts survive navigation and set switches during the current app session. Save a card before refreshing or closing the tab.
- Delete cards or sets with a temporary Undo action.
- Export all sets as JSON. Import validates and sanitizes older and newer backups, merges sets by ID, and keeps unrelated local sets. Importing the same set ID replaces its saved contents.

## Storage

Cards, images, and study progress are stored in IndexedDB (`flashcardsDB`) with a localStorage backup (`flashcards_app_v1`). The existing app's storage format is supported. Writes are serialized and timestamped so the newest successful copy loads after a refresh. Storage failures are surfaced in the interface; unreadable data is preserved instead of being automatically replaced.

Local saving works without an account. Once Supabase is configured, **Sync devices** lets you create/sign in to an account and share cards and red/yellow/green progress across devices. Local changes are saved immediately; cloud changes are merged against the last synced snapshot, so different cards rated on two devices do not overwrite each other. Changes made offline retry when connected. While signed in, the app checks for updates every 15 seconds and when it regains focus. Fonts use Google Fonts with local system fallbacks.

## GitHub Pages and cloud setup

The site is published by `.github/workflows/pages.yml`. In GitHub Settings → Pages, choose **GitHub Actions** as the source. The workflow derives the correct repository base path, builds the app, and publishes `dist`. Hash routes (for example `/flashcards/#/learn`) allow direct links and refreshing on GitHub Pages.

1. Create a Supabase project and run `supabase/setup.sql` in its SQL Editor. The table and save function allow each authenticated user to access only their own state; version checks reject a stale concurrent save.
2. Add repository **Actions variables** `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`, using the project URL and public publishable key (or legacy anon key). Never use a secret/service-role key. For local development, put those public values in an ignored `.env.local` file.
3. In Supabase Authentication → URL Configuration, set Site URL to the published GitHub Pages URL and allow that URL as an email-confirmation redirect.
4. Re-run the Pages workflow after updating variables. Choose **Sync devices** in the app, create an account and confirm its email, then sign in with the same account on both devices. Alternatively, the project owner can create the app's account in Supabase Authentication → Users; this avoids needing signup email delivery for a personal study app.

Progress from the old localhost URL stays in that browser's storage. To carry it to the published site, Export it from localhost and Import it on the published site once; then sign in to sync it. A fresh device downloads the cloud version without resetting its ratings to red. Export remains available as a backup. Use the same published URL on each device.

## Mobile Software Engineering final review set

The existing Android midterm set is now **Mobile Software Engineering · Final · December 3, 2026**. It retains the same internal set ID so that the update reaches the existing account instead of installing a duplicate set. The bundled set has **123 cards across 14 sections**, including the four previously requested XML layout exercises. Counts by section are 5, 5, 6, 7, 23, 19, 6, 10, 6, 9, 6, 10, 5, and 6.

The final review adds 44 subject cards (including the DTD/physical-DP questions), revises 26 existing cards, and retires three old IDs: the standalone XML Schema card is replaced by DTD; DP conversion is merged into the combined DP definition/conversion card; and the standalone single-Activity question is absent from the final review. Content version 7 removes all 14 “Carefully review…” reading reminders from the bundled and existing exam sets. Remaining answers, ratings, sections, and section selection are preserved; the cleanup syncs to other devices. Activity/fragment lifecycle prompts now ask for three callbacks. XML layout exercises remain relevant to the final's picture-to-XML requirement.

Final review explanations use the supplied slides, with page references, bullet explanations, tables and relevant Java/XML/SQL/JSON examples. Code fragments adapt lecture examples and identify required surrounding app setup. At the student’s request, content version 8 clarifies assets versus raw resources with a comparison table and paired Java examples, citing Android Developers and labeling the added material as supplemental clarification. Content version 9 simplifies the XML-versus-regular-files answer to two bullets using Lecture 14. Content version 10 reduces the REST-principles answer to exactly three bullets matching the review: resources, representations, and application state. Unchanged saved answers upgrade automatically; personal edits, deleted cards and ratings remain intact. Previously authorized compiler and R.java supplemental explanations from the midterm remain clearly labeled. ViewPager answers now use Lecture 13's coverage.

Content version 6 upgrades the existing set once in local storage and in the cloud: rename the set, update only unchanged bundled fronts/backs, retire the three obsolete bundled IDs, insert the new cards in review order, and append sections 9–14. Retained cards keep their confidence colors, personal edits, images, and explicit section assignments. New cards start red. Removed old cards are not resurrected; subsequent edits, deletions, renames, and unassignment survive refresh. Unrelated study sets remain unchanged.

The compatibility filename is `src/data/android-midterm.json`. The migration manifest is `src/data/final-review-migration.json`; installation and repairs remain in `src/lib/midterm.js` and `src/lib/midterm-corrections.js`. SQL is now available in the code editor and syntax highlighting. Export remains available for a transferable backup.

## VR Portfolio 1 personalized quiz deck

**VR Portfolio 1 — Personalized Quiz** installs once alongside the Android
midterm and existing personal sets. It contains **46 cards in four sections**:

- Demo 1 — Ferris wheel: graphics & transforms (9 cards).
- Demo 2 — Table tennis: physics & tracking (14 cards).
- Demo 3 — Fire response: procedure & manipulation (13 cards).
- Demo 4 — Warehouse hunt: locomotion & comfort (10 cards).

Each section begins with a brief demo-summary card, with important concepts
highlighted. The following 42 cards correspond one-for-one, in order, to every
question under the four demos in the student's `QUIZ_GUIDE.md`. Each detailed
answer includes a short quiz response, the submitted implementation, plain-English
definitions/examples, and relevant limitations. These are practice questions,
not the professor's actual personalized quiz. Answers were checked against the
portfolio source at commit `751e0837db920eddaefa3eb86802f6f9ce9159b8`.

The deck clarifies that the Unity solver has **180 fixed updates per second with
four integration/contact substeps each**, not necessarily exactly 720 total
collision queries. It also includes the actual rounded hunt-score formula and
distinguishes desktop/editor tests from physical-headset observations.

Content version 2 uses the student's preferred plain-English normal-map quiz
answer, explaining how the cabin walls look like ridged metal without changing
their geometry. The wording migrates once in existing local/cloud decks only
when the old bundled answer is unchanged; personal edits, removed cards, section
assignments and study progress are preserved.

Content version 3 makes the lighting front self-contained: “Which light types
are used in my Ferris-wheel demo, and what does each one do?” The same guarded
migration now handles fronts and backs independently, keeping the existing
answer, personal edits and ratings intact.

Content version 4 replaces the UV-unwrapping card's short answer with the
student's preferred plain-English explanation: a 2D texture on the 3D cabin,
one-quarter of the horizontal U range per wall, and the full V range from 0 at
the bottom to 1 at the top. The detailed implementation notes are unchanged.

Content version 5 replaces the machine-feed short answer with the student's
preferred wording about predicting the launch trajectory, clearing the net and
using normal physics after launch. Detailed notes and study progress remain intact.

Content version 6 uses the student's plain-English drag and Magnus definition,
including topspin, backspin, wind and the limited spin-effect coefficient.
The detailed implementation notes and study progress are preserved.

Content version 7 uses the student's preferred swing-speed answer, explaining
controller movement and rotation, contact-point speed and the resulting bounce.
The detailed implementation notes and study progress are preserved.

Content version 8 uses the student's preferred tunneling-prevention answer,
explaining path checks, moving-paddle detection and four smaller physics steps.
The detailed implementation notes and study progress are preserved.

Content version 9 simplifies the Reset View short answer: correct the facing
direction by rotating the rig around the head while preserving position, height
and hunt progress. Detailed notes and existing study progress remain intact.

Content version 10 uses the student's preferred seated/standing calibration
answer: measure headset height once per calibration, set a 1.6 m starting eye
height and preserve natural head movement afterward. Detailed notes and progress
are preserved.

The source is `src/data/vr-portfolio-1.json`; `src/lib/study-sets.js` handles
one-time installation. Local saves and cloud downloads install missing bundled
sets without overwriting existing cards, section assignments, progress or active
selection. Deliberate deletions are recorded and are not reinstalled on refresh
or another device. A transferable import file is available at
[study-decks/vr-portfolio-1.json](https://daguilar2023.github.io/flashcards/study-decks/vr-portfolio-1.json).
Import merges by deck ID; importing over the same deck intentionally replaces
its content and ratings, so do not reimport after studying unless that is intended.

## Validation commands

```sh
npm run lint
npm test
npm run test:database # Node.js 24 recommended for the isolated Postgres test
npm run build
npm audit
```

Browser tests use an installed Google Chrome and isolated desktop/mobile contexts. They cover editing, draft navigation, code and images, study progression and shortcuts, old backups, HTML sanitization, storage failures, and responsive layout. Screenshots are written to `test-results/`.

Tests also cover ordered section completion, optional assignments, section changes, restart persistence, and merging section edits and resets across devices. Browser tests run on an isolated local port with cloud credentials disabled. Sync tests exercise concurrent updates, offline recovery, updates during pending requests, cloud downloads, and hash routes. The database test runs the actual setup SQL in isolated Postgres (PGlite), checking row-level isolation, anonymous access denial, and stale-write rejection. Live account saving and downloading were verified against the provisioned Supabase project.

## Source

- `src/FlashcardsApp.jsx`: library, routing, set and card actions, study sessions.
- `src/components.jsx`: dialogs, rich editor, card rendering, icons.
- `src/lib/model.js`: validation, sanitization, progress, and traversal.
- `src/lib/storage.js`: backward-compatible loading and queued persistence.
- `src/App.css` and `src/index.css`: app styling and responsive layouts.

Four original XML layout practice cards (easy and semi-difficult LinearLayout and ConstraintLayout) follow review card 060. Each has a generated diagram, full XML solution, and slide-based explanation. Existing copies install these once with red ratings while preserving prior progress and edits; removed practice cards stay removed.

The layout attributes review card includes one semantic table per layout, with parent/child scope, example values, and meanings drawn from Lecture 11. Tables scroll sideways on narrow screens and survive editing, exports, and cloud sync. Content version 4 upgrades the unchanged original answer while preserving personal edits and progress.

Lecture 13 supplies the navigation review answers. Navigation answers use bullets, professor examples, updated class names shown in the lecture, and relevant Java/XML fragments. Content version 5 upgrades unchanged older navigation fronts/backs in existing local and cloud sets, preserving personal edits, deliberate deletions, section assignments, and every card rating. No new cards are installed by this content revision.
