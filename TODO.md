# TO DO

Working backlog of feedback and small fixes not yet acted on. Not
interviewer-facing (see README's Feature Roadmap for that) — this is a
scratch list for planning the next pass of work.

Everything completed up to v1.8.0 was cleared out of this file on
2026-10-07. Those entries (with their file-by-file breakdowns, which
`AI_MEMORY.md` still points at by name) are in git history: see `TODO.md`
as of commit `d1a8669`.

## Open

- [ ] **Stat-block links, what's left (narrowed 2026-10-27).** Now built:
      PC-scaled summon counts ("equal to [twice] the number of PCs"),
      the one fixed abbreviation idiom ("as many Lackeys as there are
      PCs"), and buttons on an Environment's Potential Adversaries line.
      Still not covered: any *other* way the book shortens a name (there's
      no general fuzzy match, only that one idiom), and automatic face
      detection for art — framing is still set by hand.
- [ ] **Advanced format, loose ends (image cleanup done 2026-10-27).**
      `frame-images` now gets swept for orphans after every Campaign Frame
      edit/delete and travels with Export Data. Still open: text doesn't
      flow between pages while typing (Fit to pages is a button), a block
      taller than a page can't be split, and Homebrewery's stat-block/
      class-table snippets aren't ported — each is its own substantial
      editor feature, not attempted alongside the smaller items above.
- [ ] **Campaign Frames, next steps (none asked for yet).** Frame maps;
      cover art for the official frames (Connor would have to supply
      it); rolling on a frame's tables; using a frame's mechanics inside
      a Session (e.g. a Pivoting Fate countdown on an Adversary tile).
- [ ] **A collapsed stack still lists every member's row.** Collapse All
      hides HP/Stress on single tiles, but a stack's rows are its trackers
      and stay. Connor wants to revisit how stacking behaves; keep this
      with that conversation.
- [ ] **Dialogs/messages, step two of two — done 2026-10-27.** A quiet
      toast (`lib/toast` + `ToastHost`) now covers in-flow/background
      saves during live play (HP marks, reorders, renames, rolls, region
      picks) where the screen already shows the result either way;
      destructive or load-bearing actions (delete, create, pull-in, export)
      still use the blocking dialog. The file pickers (export, import, add
      music) are still the operating system's own and can't be restyled —
      that limit isn't going away.

## Waiting on Connor

- [ ] **Loot items' own roll/lookup Value (2026-11-01).** All 60 Loot
      records exist but none have their Value (the corebook roll number)
      filled in — Connor's original source for that list didn't make it
      into this conversation. Core + Hope & Fear Consumables (120 records,
      each with its Value) are in. Don't guess Loot's numbers from name
      order; wait for Connor to resupply them the same way.

## Parked (Connor's call, don't raise again unprompted)

- Condense / Standard / Expand stay as options beside Table.
- Party tile colours stay as they are (not brightening yet).
- The one-off "Session 1-------" e2e flake: ignore unless it recurs.
- Faster verification runs: low priority.
