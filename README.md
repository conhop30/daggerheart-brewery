# Daggerheart Brewery

A local-first Electron desktop app for authoring and running homebrew
content for **Daggerheart**, Darrington Press's tabletop RPG. It covers both
halves of what a Game Master actually needs: a structured content builder
for every rule-book type (Classes, Domains, Adversaries, Equipment, etc.),
and a **Session Builder** for running a live game session on top of that
content (Fear tracking, live Adversary/Environment stat tracking, a
standing Party roster, dice-backed loot rolls).

Full product context — vision, UX flows, and the original data model — lives
in [`daggerheart-hub-spec.md`](daggerheart-hub-spec.md).

## Overview

The app started as a two-tier system (Electron + a Spring Boot/SQLite
backend) and was deliberately re-architected into a **local-first, backend-
less desktop app**: a single JSON file on disk is the entire database, owned
directly by Electron's main process and exposed to the React UI over a
narrow IPC bridge. That decision — and the reasoning behind it — is the
first entry in [Engineering Challenges](#engineering-challenges--how-they-were-solved)
below, since it's the architectural decision everything else in the repo
builds on.

Every content type (12 in total) has full create/edit/delete backed by real
validation logic (e.g. a Secondary weapon can't be Two-Handed, a Class's two
Domains must be distinct), a real automated test suite (unit + end-to-end),
and a working, installable Windows/macOS/Linux build via `electron-builder`.

## Download

A Windows installer is on the [Releases page](https://github.com/conhop30/daggerheart-brewery/releases/latest)
(also linked from the [portfolio page](https://conhop30.github.io/projects/daggerheart-hub/)).
It isn't code-signed, so SmartScreen may ask you to choose "More info" then
"Run anyway". A fresh install ships with only the 9 Domains and 9 Classes
seeded from `apps/desktop/seed/` — no published book text is bundled.

**Updates ask first.** At startup the app checks whether a newer version is
out and, if so, shows a slim notice with **Update now** and **Later**.
Nothing is downloaded until you choose *Update now*; then it downloads with a
progress bar and offers **Restart & install** (or installs the next time you
close the app). *Later* leaves everything exactly as it was and doesn't ask
again about that version. Settings → About & Updates has the installed
version, a manual check, and an off switch. Where an install can't replace
itself (a dev build, an unsigned macOS app, or a release published without
an update manifest) the same notice still appears but its button opens the
download page instead. Installs from before this feature don't have it — they
need one manual update.

## Tech Stack

| Layer | Choice | Why |
|---|---|---|
| Desktop shell | **Electron 31** | Cross-platform native window + filesystem access, with `contextIsolation: true` / `nodeIntegration: false` — the renderer never touches Node or the filesystem directly, only a narrow `contextBridge` API (`window.daggerheart`). |
| UI | **React 18 + TypeScript** | Component-driven UI with types enforced end-to-end, from the store's data shapes through the IPC bridge to the components that render them. |
| Build tool | **Vite 5** | Fast dev server + HMR during UI iteration, and the same config's transform pipeline is reused by Vitest for unit tests. |
| Data layer | **A single JSON file, no database engine or ORM** | `electron/store.js` is plain Node — synchronous CRUD + validation functions operating on an in-memory cache that's flushed to `~/.daggerheart-hub/data.json`. No SQLite, no Prisma/TypeORM. Chosen specifically so the same data-layer approach can be ported to a future React Native mobile client, which can't embed a JVM (ruling out the original Spring Boot backend) or a native SQLite driver the same way Electron can. |
| State management | **Component state + two React Contexts** | No Redux/Zustand. Almost all state is local to the page that owns it (the same drill-down pattern used throughout: gallery → detail → nested list). `GameSetsProvider` is a root-mounted context for the handful of values (Game Sets) that need to be visible from every form at once; `MusicProvider` is a second one that owns the single app-wide `<audio>` element and playback state, so Session music survives navigating away instead of unmounting with the view that started it. |
| Styling | **Plain CSS with custom-property design tokens** | No Tailwind/MUI dependency. Light/dark theming is two value sets under the same CSS variable names (`tokens.css`), swapped via a `data-theme` attribute — component CSS never needed to change when theming was added. |
| Rich text | **Tiptap 3** (`@tiptap/react`, `tiptap-markdown`) | Session Notes format live as you type (`# `/`**`/`- ` become real headings/bold/lists in place, Obsidian-style) while still storing and round-tripping plain Markdown — the same portable text format every other free-text field in this app already uses, not a proprietary rich-text blob. |
| Unit testing | **Vitest** | Drives `electron/store.js`'s CRUD and validation rules directly (idempotent-by-name creates, rename-collision handling, domain-pair/weapon-burden validation, export/import merge semantics) without ever touching the real on-disk store — each test run gets a throwaway directory via a `DAGGERHEART_STORE_DIR` env override. |
| End-to-end testing | **Playwright**, via `_electron.launch()` | Drives the *actual* packaged-shape Electron app — a real window, real IPC round trips, a real (throwaway) store file — not a mocked browser page. |
| Packaging | **electron-builder** | Produces a real NSIS installer on Windows (dmg/AppImage configured for macOS/Linux), verified by installing and running the unpacked build end to end. |
| Updates | **electron-updater** | Drives the "update now?" flow against GitHub Releases, wrapped in a small unit-tested state machine so the app always asks before downloading. |

## Architecture

```
apps/desktop/electron/   Electron main process: owns the JSON data file,
                          exposes it to the renderer via a preload bridge
apps/desktop/seed/       Core Set content (Domains, Classes, Cards,
                          Ancestries, Communities), loaded on first run
apps/desktop/src/        React + TypeScript frontend (the renderer process)
```

- **`electron/store.js`** is the entire database: an in-memory cache backed
  by `~/.daggerheart-hub/data.json`, with a `makeCollection()` factory
  giving every content type idempotent-by-name create, PATCH-semantics
  update, and delete for free, plus per-type validation (foreign-key checks,
  enum checks, cross-field rules) layered on top.
- **`electron/preload.js`** exposes that store to the renderer as
  `window.daggerheart` via `contextBridge` — a fixed, narrow set of
  `list/create/update/remove` calls, never raw Node/filesystem access.
- **`src/api/client.ts`** is the renderer-side counterpart: every API call
  goes through this bridge instead of `fetch`, and gracefully degrades (with
  a clear on-screen message, not a crash) when the app is opened in a plain
  browser tab where `window.daggerheart` doesn't exist.
- **Export/Import** (from the Home page) is the deliberate substitute for
  live sync: Export writes the whole store to a JSON file via a native save
  dialog, Import reads one back and upserts by id. No conflict resolution —
  last-imported-wins is a design choice, not a placeholder for something
  smarter later.

## Features

### Content authoring (complete)

All twelve Daggerheart content types — Class, Subclass, Domain, Domain
Card, Adversary, Environment, Weapon, Armor, Loot, Consumable, Community,
Ancestry, and Transformation — have full create/edit/delete, backed by real
validation. Highlights:

- **Domains render as a real gallery**, not a flat list: color-swatched
  banners, a Class-filter row that narrows the grid to a selected Class's
  two Domains, and a click-through to that Domain's own card builder — a
  grid of poker-card-shaped tiles (`aspect-ratio: 2.5 / 3.5`) with an
  illustration band, level badge, and scrollable rules text.
- **Game Sets** (the mechanism for grouping Core vs. homebrew content) can
  be created inline from any form via a shared `GameSetSelect` component,
  immediately available everywhere else through `GameSetsProvider`.
- **Feature lists are drag-to-reorder** (Class Features, Specialization/
  Mastery/Foundation Features, Impulses, Experiences, etc.) via a shared
  `useDragReorder` hook — plain HTML5 drag-and-drop, no external library.
- **Settings**: Light/Dark/System theme (System tracks the OS preference
  live) and window-size presets, persisted to `localStorage` since it's a
  per-machine UI preference, not game content.
- **Adversaries & Environments render as a condensed stat-block gallery**
  with four viewing modes instead of one fixed layout: **Table** (the
  default — a full-width reference table like Equipment's, with Tier,
  Difficulty, HP, Stress, Type and Experiences for Adversaries and Tier,
  Difficulty and Type for Environments, where clicking a row opens its stat block in
  place, with Recently Viewed as a strip of chips above it), **Standard**
  (compact tiles + a spotlight column showing the full stat block for
  whichever tile was last clicked, without reflowing the grid),
  **Condense** (name/tier/type only, maximizing how many entries fit on
  screen at once), and **Expand** (every matching entry renders as its own
  full stat sheet inline, opting into more screen space on purpose instead
  of a single narrow detail column). A compressed "Recently Viewed" history
  (name, tier, and Adversary type/Environment category) sits pinned above
  the spotlight's own scroll region — visible at all times, never requiring
  a scroll to reach it — with name/description search and a Tier filter
  alongside the mode toggle. The generic `StatGallery<T>` component (tile
  grid/expanded grid + spotlight + MRU history + search/filter/mode state)
  and `StatRail` (a bordered, hairline-divided stat band replacing rounded
  pill chips, mirroring the corebook's own boxed stat line under a name)
  are reusable — this pass applies them to Adversaries and Environments
  only, the two content types with the most stats per entry. The page
  itself runs wider than the app's other browse pages (`min(1680px, 96vw)`
  vs. the shared 1100px default) since the browsing area is meant to be
  the strong point of sizing here.
- **The spotlight view renders a book-accurate stat sheet**, not the app's
  usual dark theme — `AdversarySheet`/`EnvironmentSheet` reproduce the
  corebook's own printed layout (parchment surface, black serif type, an
  oxblood accent for the subtitle/section headers, a boxed stat line,
  italic feature-type tags) via a scoped `StatSheet.css`, a deliberate,
  intentional exception to the rest of the app's dark UI palette. Each
  sheet has an **Export as Image** button (`html-to-image` rendering the
  DOM node to a PNG, saved via the same native save-dialog pattern as
  Export/Import) so a GM can pull a single Adversary or Environment out as
  a shareable image. Adversary carries the corebook's own type taxonomy
  (Standard/Bruiser/Horde/Leader/Minion/Ranged/Skulk/Social/Solo/Support,
  plus a free-text note for Horde's "(N/HP)" parenthetical) and Environment
  carries its category (Exploration/Event/Social/Traversal) — both
  editable in their forms, and backfilled for all 251 imported Adversaries
  and 47 imported Environments by recovering the type/category word the
  original PDF parse had left stuck onto the front of each description.
- **Feature sections are data-driven, not hardcoded.** An Adversary's or
  Environment's features are stored as a free-form map of section →
  features, and the sections themselves (Passives, Actions, Reactions, and
  the newer **Evolutions**) are defined in one registry,
  `src/lib/featureKinds.ts`. Every editor and stat sheet iterates that
  registry plus any extra keys already on a record, so supporting a new
  rules element is a one-line change — and a homebrew system can add (or
  remove) a section of its own straight from the editor ("Lair Actions",
  "Phase 2", …) with no code change, since the store persists whatever
  keys it's given.
- Content is seeded in directly from official PDFs rather than hand-typed:
  the **Core** Game Set carries the full 189-card domain reference, all 9
  Classes with their 18 Subclasses, 251 Adversaries, 47 Environments, 152
  Weapons, and 39 Armors, all parsed out of the corebook. A second Game Set, **Hope & Fear**, adds that expansion's
  4 Classes/8 Subclasses, 6 new Ancestries, 6 new Communities, 6
  Transformations, a new Dread Domain, and its own Adversary/Environment/
  Equipment/Loot tables — kept fully separate from Core so it can be
  toggled off. A follow-up sanitization pass cleaned the parser's residue
  out of the imported Adversaries/Environments: trailing next-entry names
  and page headers glued onto feature text, features whose name/description
  boundary had shifted (rebuilt by hand from the raw text), dropped numbers
  in "Relentless ()"/"Minion ()", and encoding artifacts. Corebook
  Loot/Consumables and the Hope & Fear Consumables
  table are the one known gap: their source tables interleave two
  print columns badly enough under text extraction that automated parsing
  couldn't hit the same accuracy bar as everything else, so they were
  deliberately left unseeded rather than imported with silent corruption.

### Campaign Frames

A Campaign Frame is the rulebook's format for pitching a setting: a pitch
to read aloud, tone/themes/touchstones, an overview, notes on how certain
Communities, Ancestries and Classes fit, Player and GM Principles,
Distinctions, an inciting incident, custom Campaign Mechanics and session
zero questions. The Campaign Frames page holds them as a gallery; opening
one gives a reading page in the book's section order with a jump list, and
only the sections that have been written.

- **One entry shape for every repeatable section.** A Community's notes
  and prompts, a principle, a distinction and a mechanic are all a heading,
  a body, optional questions and optional tables, so one editor
  (`FrameEntryListEditor`) and one reader component serve seven sections,
  driven from a single list (`lib/frameSections.ts`) that fixes their
  titles and order in both places.
- **A deliberately small markup**, parsed to data rather than HTML
  (`lib/frameMarkup.ts`): bold, italic (each may hold the other), bullets
  and sub-headings. `FrameText` draws the parsed blocks as React elements;
  nothing is ever injected as markup.
- **Real tables** for mechanics (a countdown's values per tier, a d12
  feature table), edited in a small grid; the store keeps every row
  exactly as wide as its header.
- **A Campaign can name the frame it is played in.** Its page shows the
  frame's name and concept with a button that opens it. Deleting a frame
  never deletes a Campaign; it only clears the link.
- **Two columns** on the reading page at a click, remembered.

**The Advanced format** is the other way to write a frame: the whole thing
as one Markdown document, drawn as letter-size two-column pages, in the
manner of [The Homebrewery](https://homebrewery.naturalcrit.com) (MIT),
whose Markdown flavour (`marked-hbfm`), stain and mask images, and page
mechanics it uses; see `public/THIRD_PARTY_NOTICES.txt`.

- `\page` and `\column` break pages and columns; `{{class,prop:value}}`
  blocks carry classes and styles. Nothing flows between pages on its own,
  so the editor says which pages are over-full and **Fit to pages** lays the
  document out off screen and inserts the breaks.
- **Watercolor stains and watercolor-edged pictures**: a stain is a coloured
  box shown through a mask image; an edge, center or corner picture is an
  oversized box holding the image, masked and placed with CSS custom
  properties. A snippet bar writes each one.
- **Pictures** are copied into `<data dir>/frame-images` and served over the
  app's `dhmedia:` scheme, not stored in `data.json`. Like music, they are
  not part of Export Data.
- **Everything is drawn inside a Shadow DOM root**, so page CSS and the
  app's CSS can't touch each other, and a frame's own CSS (its Style tab)
  applies to its pages only. The built-in styles sit in a cascade layer, so
  a plain `h1 { ... }` in a frame's CSS wins.
- **The page HTML comes from the author's text, so it is sanitised**
  (DOMPurify: no scripts, handlers, frames or style tags; pictures only
  from https, embedded data or the app itself) before the app's one use of
  `dangerouslySetInnerHTML` draws it. Unit tests pin what gets through.
- **The look follows the rulebooks' own frame pages** (running header,
  teal headings, gold sub-heads), measured from them; their commercial
  typefaces are not bundled.
- **Export PDF** prints the pages at full size through Electron's
  `printToPDF`, one sheet per page.
- **A structured frame converts** (`lib/frameToMarkdown`) and keeps its
  sections, so it can switch back.
- **A built-in Guide** (`lib/brewGuide.ts`): a fixed example frame, source
  beside result, covering every construct. It is a constant shown in place
  of the frame's own text while its tab is open; it feeds no state, so it
  cannot overwrite what is being written.

### Session Builder (complete, and growing)

A second top-level section for actually *running* a game on top of the
content above, as opposed to authoring it. Delivered in three phases:

- **Phase 1 — Campaigns & Party (done).** A Campaign gallery (same
  banner-grid pattern as Domains) holding a standing Party roster per
  Campaign. A Party member is a name, a Class and Subclass (two of each
  when multiclassed) and a Heritage (Ancestry, or two for a mixed one, +
  Community), all picked from the app's own content as labelled chips. (They began as a name plus
  freeform HP/Stress "trackables"; a real session showed the GM never
  tracks player HP, so v1.8.0 removed them.) A member's tile is backed by
  their Subclass: an image uploaded on the Subclass, else a picture named
  after it in the install's own `subclass-backdrops` folder (never shipped
  with the app), else a gradient of the Class's two Domain colours. A tile
  is wide and short, so it crops most of a picture away; a **Framing**
  preview on the Subclass (and on a member's own portrait) is dragged to
  choose the part that shows, stored as a focus point. The
  Campaign page puts Sessions and the Party in two columns under bold ruled
  headings; the Sessions list shows seven and scrolls. Deleting a Campaign cascades
  to delete its Party — the one deliberate exception to the rest of the
  app's no-cascade-delete rule (see [Engineering Challenges](#engineering-challenges--how-they-were-solved)).
- **Phase 2 — Loot & Consumable Tables (done).** Reusable, rollable tables
  scoped to a Game Set, on the Equipment page: each table holds up to four
  rarity sections (Common/Uncommon/Rare/Legendary), and each entry is a
  `{position, lootId}` reference into a real Loot or Consumable record —
  never a copy, so editing the source item is reflected everywhere it's
  referenced. Positions are validated against the corebook's actual
  item-rarity mechanic (Common caps at 24, Uncommon 36, Rare 48, Legendary
  60 — the highest sum reachable by that rarity's larger d12 pool), with
  uniqueness enforced per rarity. A shared `ItemPicker` (searchable across
  every Game Set, not a flat dropdown) selects which item an entry points
  to. The Combat panel's pickers use the same component with Tier and type
  filters switched on, and its search box reads those too ("t2 bruiser"). The actual roll math (`rollD12Pool`/`sumPool`/`resolveTableRoll`) is
  pure, dependency-free functions with an injectable RNG, so the dice logic
  itself is unit-tested deterministically rather than through the UI.
- **Phase 3 — Live Sessions (done).** Fear tracking (0–12, a clickable pip
  track), pulling Adversaries/Environments into a session as independent
  snapshot copies — not references, so editing or even deleting the master
  content later can't corrupt an in-progress session — with HP/Stress
  tracked as *marked boxes* (Daggerheart's actual mechanic) on a −/+
  stepper. One page, not a tab switch: the
  combatant grid is always on screen, with a Loot Roller (wired directly
  to Phase 2's tables, appending every roll to a reverse-chronological
  session log, which also takes items searched for by hand or sent from
  the Equipment page) alongside the Music panel and a condensed Adversary
  readout in the sidebar. The board itself is split into **Combat tabs**
  (drag to reorder, double-click to rename), each with its own Adversary/
  Environment roster, so several encounters can be prepped ahead without
  disturbing the one in play; the tabs themselves carry forward across a
  Campaign's Sessions, even though what's pulled into them deliberately
  does not (see the carry-forward section below). Each tab shows its
  **Battle Points** (the corebook's `(3 x PCs) + 2` budget against what the
  roster costs by Adversary type, with the rulebook's adjustments), and
  Minions are tracked as **stacks**: one tile with a count, where defeating
  one just lowers the count, and single Minions or whole stacks can be
  dragged to split, merge or mix them into groups. Any other identical
  Adversaries **stack into one stat block** by dragging one across the
  others: each keeps its own record (so its own HP, Stress and Conditions)
  on a row of its own, with the attack and Features printed once. The whole
  stat block is the drag handle, and a drag shows an outlined card at the
  pointer with a running count. **Kill** moves an Adversary to a pooled
  Slain tally instead of forgetting it. **Notes** have renamable tabs that
  follow the Combat tab of the same name and carry forward, format live as
  Markdown is typed (headings, bold, bullet/numbered lists — see Tech
  Stack's Tiptap row) with a raw-Markdown toggle for anyone who'd rather
  edit the syntax directly, and can reflow into 2 columns per tab. Fear is a rail
  fixed to the window's left edge. The planning is pure functions
  (`lib/battlePoints`, `lib/minionGroups`) with the UI only laying the
  result out. Built as independent, self-contained panels on
  purpose — `SessionView` itself is a thin shell that owns no combat
  state at all, so any one panel can be reworked without touching the
  others (see
  [Engineering Challenges](#engineering-challenges--how-they-were-solved)).
  GM note-taking lives in the Journal bubble instead (app-wide, scoped
  per-Campaign) — see the carry-forward section below.


**Follow-ups after the three phases:**

- **A Campaign carries forward across sessions — except the board.** Most
  things follow the Campaign into its later sessions: the Party (names,
  Class, Subclass, Heritage, notes), Combat and Notes tabs, Fear, the music
  region, and the loot log. An edit made in session N applies to N and the
  sessions after it and **never rewrites an earlier one**. The board
  (pulled-in Adversaries/Environments) is the deliberate exception: it's
  scoped to the exact session it was pulled into and never carries, so
  *New Session* always starts with an empty board to build fresh — a GM
  shouldn't have to clear out last time's stat blocks by hand. *Clone Most
  Recent* exists for the opposite case, a fight spanning a real-world
  session boundary: it explicitly duplicates the source session's board
  (an independent copy from the moment it's made) and otherwise lands at
  the end of the timeline the same way a plain new session does. Deleting
  a session hands what it authored to the next one so later sessions don't
  change — except the board, which simply goes with it, since nothing was
  ever inheriting it. Session and Party-member names are unique per
  Campaign rather than across the whole app, so two Campaigns can each have
  a "Session 1". (GM note-taking lives in the Journal bubble instead — an
  app-wide floating panel scoped per-Campaign, not per-Session. A
  Campaign's *first* Session also inherits that Campaign's own default
  Music region, if one is set.)
- **Campaign banners at a glance.** Each Campaign has a party level (1–10),
  and its banner shows that level and the players' names.
- **Music library.** A tab under Campaigns: audio files are copied into the
  app's own folder and filed into user-made *regions* (folders like "The
  Sunken Coast"), each with one default track. A region can override the
  built-in *Everywhere* default, and a Session picks a region; a GM
  switches which region is playing by hand whenever they want different
  music, the same way they'd switch a playlist. A region can also be
  scoped to one Campaign instead of the whole app — offered only from
  that Campaign's own Sessions, invisible to every other Campaign — and a
  Campaign can set its own default region, pre-filling its first Session's
  pick. Audio is served to the renderer over a small custom `dhmedia://`
  protocol that answers byte-range requests by hand, since a looping
  `<audio>` element can't seek on a source that can't.
- **Music survives leaving the Session.** The player used to live inside
  `SessionView` and stop the moment you navigated away — unmounting a
  React component unmounts its `<audio>` element with it. Playback state
  moved into a root-mounted `MusicProvider` (see Tech Stack) instead, so a
  Session's music panel and a bottom-right floating mini-player (Play/Pause,
  volume, and a "Back to Session" button that jumps straight back to it from
  anywhere) are just two different views onto the same context, and only
  the mini-player unmounts when you leave.

## Engineering Challenges & How They Were Solved

**1. The original architecture couldn't reach a future mobile client.**
The app originally paired Electron with a local Spring Boot + SQLite
backend. That's a dead end for a planned React Native client, which can't
embed a JVM (or a native SQLite driver) the way Electron can. Rather than
maintaining two backend implementations long-term, the Spring services were
dropped entirely in favor of a local-first model: `electron/store.js` is
plain Node holding the exact same CRUD/validation rules, operating on a
single JSON file instead of a database. Record ids moved from server-
assigned auto-increment integers to client-generated UUIDs, since there's
no longer a single authority handing out ids. This is the single biggest
architectural decision in the project, and every layer above it (IPC
bridge, API client, component data-fetching pattern) was built to match.

**2. A packaged build opened a completely blank window.**
`electron-builder`'s output loads `dist/index.html` over `file://`, where
Vite's default *absolute* asset paths (`/assets/index.js`) resolve against
the filesystem root, not the `dist/` folder — the script tag 404s silently,
the window opens, and nothing renders. Root-caused by comparing dev vs.
packaged network behavior, then fixed with one line (`base: './'` in
`vite.config.ts`) to emit relative paths instead. Verified by installing
the actual built installer and confirming the app loads real data with no
console errors.

**3. The installer build failed only inside this repo's folder.**
`npm run electron:build` intermittently failed with
`EPERM: operation not permitted, rename ... win-unpacked.tmp -> win-unpacked`.
Not a code or config bug — the repo lives inside a OneDrive-synced folder,
and OneDrive's sync agent was locking freshly-extracted Electron files
before `electron-builder` could rename them into place. Confirmed by
reproducing the same build against an output directory outside the synced
folder, where it succeeded immediately. Documented as a known environment
gotcha with a one-line workaround (`--config.directories.output` pointed
outside the sync scope, or pausing sync for the build) rather than papering
over it with a retry loop.

**4. A silent React crash produced "a blank colored background, no error."**
Opening the app in a plain browser tab (`window.daggerheart` undefined)
should show a clear "needs Electron" message — instead the page went
completely blank. Root cause: `apiClient`'s methods threw *synchronously*
instead of returning a rejected Promise, so the `.catch()` on every caller
(`useApiList`, `GameSetsContext`) never ran — the throw happened before a
Promise existed to attach it to. A synchronous throw inside a `useEffect`
with no error boundary anywhere in the tree causes React to unmount
*everything*, not just the failing component — hence the blank page with no
console-visible explanation. Fixed by making every `apiClient` method
actually `async`, turning the throw into a rejected Promise the existing
`.catch()` handlers could actually see. A permanent regression test was
added that runs against a plain Chromium tab instead of Electron (every
prior Playwright test ran inside Electron, so none of them could have
caught this class of bug).

**5. A dev-server port collision silently loaded the wrong app.**
`wait-on tcp:5173` only confirms *something* is listening on that port —
not that it's this project's Vite server. Since 5173 is Vite's universal
default, running this project alongside another freshly-scaffolded Vite
project risked a different dev server winning the port; `wait-on` would be
satisfied regardless, and `electron/main.js`'s hardcoded
`win.loadURL('http://localhost:5173')` would load a completely unrelated
app into the window with zero indication anything was wrong. Fixed two
ways: moved the dev port off the universal default (5183), and added
`strictPort: true` so a real collision now fails immediately with an
explicit "port already in use" error instead of drifting to 5174/5175 and
masking the problem.

**6. Cascade deletes are usually the wrong default, except when they're
not.** Every content type in the original design deliberately has *no*
cascade delete — deleting a Domain that a HeroClass still references leaves
a dangling reference that the UI degrades around gracefully, rather than
silently deleting a HeroClass a user didn't ask to touch. When the Session
Builder introduced Campaigns owning a Party roster, that same rule would
have left orphaned Party members with no page in the entire app that could
ever reach or delete them again — a real dead end, not a graceful
degradation. The fix was a deliberate, narrow exception rather than a
blanket policy change: `removeCampaign` cascades specifically because a
Party member has no independent reachability path, documented in
`electron/store.js` as the one case where the rule doesn't apply.

**7. Loot Tables and Consumable Tables are the same UI wearing two
labels.** Once the corebook's rarity mechanic was implemented for Loot,
Consumable Tables needed the exact same four-rarity ordered-entry editor —
differing only in which record type an entry references (`lootId` vs.
`consumableId`) and which collection backs the picker. Writing that editor
twice would mean every future bug fix or UX change had to land in two
places and stay manually in sync. Instead `TableDetail.tsx` is generic over
the entry shape, taking `makeEntry`/`getItemId` callbacks to abstract over
the one field that actually differs, the same way `SimpleNameDescriptionForm<T>`
already generalizes the plain name+description forms used by Loot,
Consumable, and now both Table types. One component, two call sites, zero
duplicated validation or layout logic.

**8. A generic factory doesn't always generalize — pulling the same
Adversary into a session twice exposed where `makeCollection` stops
fitting.** Every other content type's create is idempotent-by-name (create
"Ogre" twice, get the same record back) and requires a user-supplied name.
Neither holds for `SessionAdversary`: a GM pulling two Ogres into one fight
needs two independent records, and there's no user-typed name at all — the
display name is snapshotted from the master Adversary at pull-in time. Using
`makeCollection` here would have silently collapsed the second Ogre into the
first. Caught by working through the real scenario before writing the
collection, not after; fixed by hand-writing `sessionAdversaries`'/
`sessionEnvironments`' CRUD directly (always-insert create, the same
reasoning `GameSet` already established for "no natural idempotency key"),
rather than forcing every collection through one factory regardless of fit.

**9. Building Phase 3 as independent panels instead of one screen, on
request.** Sessions needed to compose a lot at once — Fear, a combat/
adventuring mode toggle, a combat view, a notes-and-loot view — and the ask
going in was explicit: build it so any one piece can be "unplugged" and
reworked without a ripple effect, expecting several iteration passes. The
result mirrored the ownership boundaries already established elsewhere in
the app rather than inventing a new pattern: `FearTrack` and the (since
removed) `ModeToggle` were purely controlled (no API awareness, like
`StatStepper`); `CombatPanel` is fully self-contained given only a
`sessionId` (it fetches and persists its own SessionAdversaries/
SessionEnvironments, the same shape `PartyRoster` already uses for a
`campaignId`); `LootRoller` needs nothing but a log array and an `onRoll`
callback, so it's droppable anywhere a "roll and report" button would make
sense later. `SessionView` itself ends up owning almost no state — it's a
thin shell wiring independent pieces together. That decoupling paid off
directly later on: when the mode toggle and its notes-and-loot view were
cut in favor of one always-visible combat page (with the Loot Roller
moved into the sidebar instead), removing `ModeToggle`/`AdventuringPanel`
and always rendering `CombatPanel` never touched the Fear track, the
Party roster, or any of the Music/Adversary-sidebar panels around it.

**10. "Carry it forward, but never rewrite the past" is a versioning
problem, not a copying one.** The obvious way to make a new session start
from the last one is to copy its data. That breaks the moment you edit the
earlier session (the copy is stale) and can't express "deleting this in
session 3 shouldn't touch sessions 1–2, but should apply to everything after
3". So nothing is copied. Each carried item is stored as *versions*
authored in a particular session, and a session's view is the newest version
at or before it (`electron/carry.js`, pure functions with their own tests):
an edit in session N writes a version at N; a delete removes only N's view of
the item (dropping N's own version and, if an earlier version exists, leaving a
tombstone at N so N doesn't inherit it) — sessions after N that were merely
inheriting from N lose it naturally, and nothing is reached into or rewritten;
session-level values like Fear resolve the same way, "own value or nearest
earlier one". Deleting a *session* is the subtle case — its versions
are re-homed to the next session, otherwise removing session 2 would silently
change what session 3 shows. Old records (written before any of this) need no
migration: a record with no lineage or session is treated as authored at the
Campaign baseline. The store is unit-tested against the exact scenarios above
and the Playwright suite drives the same flow through the real app.

**11. A notify-only update check was fine — until "ask me, don't force me."**
The first update check just linked to the download page. Turning it into a
real "update now?" flow meant `electron-updater`, whose event stream was wrapped in a
small state machine (`electron/updater.js`, no Electron imports, unit-tested
with a fake updater) so the rules are ours: never download unasked, only
install what was downloaded, and any failure falls back to the plain check
rather than blocking anything. Two findings from testing it for real: the
GitHub REST API's anonymous limit (60/hour/IP) is easy to exhaust on a shared
network — one run of the packaged app got a 403 — so the fallback now reads
the `releases/latest` redirect, which isn't limited; and a self-update can't
be driven in CI without a signed, published release, so a scripted stand-in
covers the UX in Playwright while a one-off run of the real packaged app
against a local feed confirmed the actual check → opt-in download → verified
"ready to install" path.

## Testing

```
npm test          # Vitest — electron/store.js's CRUD/validation rules
npm run test:e2e  # Playwright — drives the real packaged-shape Electron app
```

Both suites are hermetic — neither ever touches a developer's real
`~/.daggerheart-hub/data.json`. `npm test` points the store at a fresh
`DAGGERHEART_STORE_DIR` temp directory per test; `npm run test:e2e` launches
a real Electron process per test with the same env override, and starts/
stops its own Vite dev server automatically. `npm run test:watch` runs
Vitest in watch mode while iterating on the store.

The dev server defaults to port 5183. If that's taken (say, a second
session of this project), set `DAGGERHEART_DEV_PORT` to another port for
`npm run electron:dev`, `npm run dev`, and `npm run test:e2e` alike.

## Feature Roadmap

**Done**
- [x] Full CRUD + validation for all 12 core content types
- [x] Domain gallery with a per-Domain Card builder
- [x] Drag-to-reorder feature lists
- [x] Inline Game Set creation from any form
- [x] Export/Import (JSON snapshot, upsert-by-id merge)
- [x] Light/Dark/System theming + window-size presets
- [x] Real installer builds (Windows NSIS; macOS/Linux targets configured)
- [x] Unit (Vitest) + end-to-end (Playwright) automated test coverage
- [x] **Session Builder Phase 1** — Campaigns gallery + standing Party
      roster (Class, Subclass and Heritage since v1.8.0)
- [x] **Session Builder Phase 2** — reusable Loot/Consumable Tables on the
      Equipment page, and the pure-function d12-pool roll mechanic
      (`rollD12Pool`/`sumPool`/`resolveTableRoll`) driving the in-session
      Loot Roller
- [x] **Session Builder Phase 3** — live Sessions: Fear tracking, pulled-in
      Adversary/Environment snapshot tracking, and a Loot Roller wired to
      the Phase 2 tables with a reverse-chronological session log —
      **the whole Session Builder feature is now complete**
- [x] Clone-most-recent session, Campaign party level and player names on
      the banner, and a per-region Music library, each region with one
      looping default track — switched by hand, scopable to one Campaign
      or left application-wide
- [x] Campaign data carried across sessions (Party, Combat/Notes tabs, Fear,
      loot log): edits apply from a session onward and never rewrite
      earlier sessions, a delete only acts on the session it's made in;
      only name stays per-session. The board (pulled-in Adversaries/
      Environments) is the deliberate exception — session-scoped, not
      carried, so a fresh Session always starts with an empty board;
      *Clone Most Recent* duplicates it explicitly instead
- [x] Journal bubble: an app-wide floating panel for quick GM notes scoped
      per-Campaign, with categories mirroring the app's own content types
      (Adversaries/Loot/Consumables/Armor/Weapons/Worldbuilding/Other) —
      superseded the old per-Session Campaign/NPC/PC/Session Notes fields.
      The bubble itself is freely draggable and snaps to the nearest window
      edge; an entry can be dragged out of its list into its own small
      floating note (same underlying record, not a copy). A Campaign/
      Session toggle adds real per-Session notes, kept in sync by name with
      a live Session's own Notes section — which, along with Party and
      Adversaries, can be drag-reordered the same way
- [x] Combat tabs: several prepped encounters per Session, each tab with
      its own Adversary/Environment roster, carried forward across Sessions
- [x] Battle Points: the corebook's encounter budget, scored live per
      Combat tab from the roster's Adversary types, the Party's size and the
      Campaign's level, with the rulebook's adjustments
- [x] **v1.8.0 playtest round** — stackable Adversaries with a row per
      member, a Kill button and Slain tally, renamable Notes tabs that
      carry forward, a Fear rail, a two-column Campaign page, Party members
      as Class/Subclass/Heritage with Domain-coloured tiles, and the app's
      own confirm dialog and scrollbars
- [x] Mixed Ancestry on a Party member, draggable framing for tile art,
      Adversary search by Tier, type and name, and a button on any feature
      that summons another Adversary (`lib/adversaryRefs.ts` recognises the
      capitalised name; dice such as "1d4" are rolled for the count)
- [x] **v1.8.5** — Session music as a playlist: a region plays its whole folder song
      after song, with back and skip buttons and a seekable play bar;
      tracks and regions rename on double-click
- [x] **v1.8.4** — a per-Campaign image folder for maps in the Session
      sidebar, plus everything in the three entries below
- [x] Environments pinned full-width above the Combat board, Notes tabs
      that hold tabs of their own, foldable Adversaries / Environments
      sections, and lists that refetch when another page changes their
      collection (`useApiList`'s `watch`)
- [x] Minion stacks: a Minion pulls in as one counted tile; drag single
      Minions or whole stacks to split them, merge them, or mix different
      Minions into one group
- [x] In-app updates that ask first: a notice with Update now / Later,
      opt-in download with progress, Restart & install (Windows installer and
      Linux AppImage; falls back to a download link elsewhere)
- [x] Real corebook + Hope & Fear expansion content imported (Adversaries,
      Environments, Weapons, Armor, Loot, Classes, Ancestries, Communities,
      Transformations) as two independent Game Sets, replacing placeholder
      data
- [x] Condensed gallery view for Adversaries & Environments — a compact tile
      grid, a spotlight column showing the full stat block for whichever
      tile was last clicked (without reflowing the grid), a compressed
      "Recently Viewed" history (name + tier), name/description search, a
      Tier filter, and a bordered `StatRail` frame replacing the old
      rounded pill chips
- [x] Book-accurate stat sheet in the spotlight view (parchment/serif/
      oxblood styling matching the corebook's own printed layout), an
      Export as Image button per sheet, and the Adversary type / Environment
      category taxonomy (editable in both forms, backfilled for all 251
      Adversaries and 47 Environments already imported)
- [x] Condense/Standard/Expand viewing modes for the Adversaries &
      Environments gallery, a wider page layout, and a "Recently Viewed"
      history pinned above the spotlight's scroll region instead of
      requiring a scroll to reach it
- [x] A Table viewing mode for Adversaries & Environments, now the default
      (rows open in place), a wider spotlight column, and the chosen mode
      remembered per machine
- [x] Heritage and Optional Mechanics share one layout (`EntrySection`):
      alphabetical cards with full-width features and a filter by Set
- [x] Renamed the app to **Daggerheart Brewery** and gave it a real,
      hand-drawn application icon (a tankard pouring mist, in the app's own
      Hope-gold/Fear-violet palette) in place of Electron's default one
- [x] A condensed, filterable table view for Weapons/Armor/Loot/Consumables
      on the Equipment page — a dense reference table styled after the
      corebook's own equipment tables, with toggleable filter pills per tag
      (Tier, Slot, Burden, Trait, Damage Type)
- [x] Session music no longer stops when you navigate away — moved into a
      root-mounted context with a floating mini-player and a "Back to
      Session" jump; see [Engineering Challenges](#engineering-challenges--how-they-were-solved)
- [x] A frameless fullscreen mode (Settings > Window), with its own in-app
      close control since there's no OS one to fall back to
- [x] Settings: a real gear icon (the old glyph read as a dark-mode toggle),
      and a centered/padded layout matching every other page
- [x] Class/Subclass Feature descriptions are now auto-growing textareas
      with a borderless "book page" look instead of a single-line input
- [x] A "+Subclass" affordance next to a Class's subclass tabs (and its
      empty state), and a volume slider on the Music Library's own preview
      player (the Session player already had one)
- [x] Merged the Session page's Adventuring/Combat tabs into one page — the
      combatant grid is always on screen, the Loot Roller moved into the
      sidebar, and the swords/footsteps tab-switch animation is gone.
      Decoupled Music from the removed mode entirely: a region now has one
      default track (not a separate Adventuring/Combat pair), picked by
      hand like switching a playlist, and a Music region can now be scoped
      to a single Campaign instead of always being application-wide, with
      a Campaign able to set its own default region
- [x] A second, independent collapse on an Adversary tile (down to name/
      tier/thresholds plus the roll buttons, everything else hidden) and a
      "- n +" stepper on the Adversary picker to pull in several copies in
      one click instead of one at a time

**In progress / planned**
- [x] Tables as the default view: Equipment (Weapons, Armor, Loot,
      Consumables) opens as a reference table, as Adversaries &
      Environments do, with Cards one click away
- [x] Every message the app raises (delete confirmations and errors
      alike) uses the app's own dialog instead of a system pop-up
- [x] Campaign Frames: a gallery, a book-order reading page, a structured
      editor with tables, and an optional link from a Campaign
- [x] Campaign Frames, Advanced format: Homebrewery-style Markdown pages
      with pictures, watercolor stains and edges, per-frame CSS, PDF
      export; two-column reading for structured frames
- [x] A Session's board (pulled-in Adversaries/Environments) is now
      session-scoped instead of carrying forward — a new Session always
      starts with an empty board; Clone Most Recent still duplicates it
      explicitly for a fight spanning a real session break
- [x] Session Notes format live as Markdown is typed (Tiptap), with a
      raw-Markdown toggle and a per-tab 2-column reflow
- [x] Equipment into play: any Weapon, Armor, Loot or Consumable can be
      sent to a Campaign (landing in its latest Session's loot log, or a
      new Session 1), or searched for and added from inside a Session
- [x] Crash-safe saving: the data file is written through a temp file
      with a backup kept, and recovered from either if a write is cut off
- [ ] A table view for Heritage and Optional Mechanics (a shared card
      grid today)
- [ ] Campaign Frame maps, and using a frame's mechanics inside a live
      Session
- [ ] Corebook Loot/Consumables and Hope & Fear Consumables data

## Getting Started

```
cd apps/desktop
npm install
npm run electron:dev
```

This starts the Vite dev server and opens the real Electron window against
it — this is the actual app, not a browser preview. A plain `npm run dev`
in a browser tab still works for quick UI iteration, but any screen that
touches data will show a "needs to run inside the Electron shell" message,
since `window.daggerheart` only exists inside Electron.

Your data lives at `~/.daggerheart-hub/data.json` — delete it to reset to a
fresh seeded state.

## Packaging a Real Installer

`npm run electron:build` (via `electron-builder`) produces a working,
launchable NSIS installer on Windows — confirmed by installing the unpacked
build and driving it end to end. See items 2 and 3 under
[Engineering Challenges](#engineering-challenges--how-they-were-solved) for
the two non-obvious issues that had to be solved to get there, and their
fixes/workarounds.

**Publishing a release that installed copies can update to.** The in-app
updater reads an update manifest published *alongside* the installer, so a
release needs three files, not one (the installer, its `.blockmap`, and
`latest.yml`), and forgetting one quietly downgrades installed copies from
"Update now" to a "View download" link. So there's one command that does it
correctly:

1. Bump `version` in `apps/desktop/package.json` (that's what the running app
   compares against), commit, and push.
2. Write the release notes in a markdown file.
3. From `apps/desktop`: `npm run release -- --notes path/to/notes.md`.

It builds the installer in the OS temp folder (a OneDrive-synced folder breaks
the build), checks that all three files exist and agree with `package.json`,
refuses to run if the tag already exists or there's uncommitted or unpushed
work, publishes, and then confirms all three landed on the release.
`npm run release -- --dry-run` does the build and checks without publishing.
Afterwards, point the download button on the portfolio page at the new
version.

Not yet done: a real application icon (the default Electron icon is used —
`electron-builder` warns about this but it isn't fatal), and code signing
with a real certificate (the build self-signs with a local test cert, which
is why Windows still shows an "unknown publisher" warning on install).
