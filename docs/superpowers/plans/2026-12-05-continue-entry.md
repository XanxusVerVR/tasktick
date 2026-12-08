# Continue Entry Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After stopping the timer, one tap on one of today's entries saves the new time with that entry's exact info, so the Summary page totals them together.

**Architecture:** Two pure functions (pick today's distinct entries; build the copied entries for the stopped time) live beside the existing suggestion and form helpers. The editor sheet renders a "Continue" chip row for timer drafts only and saves through the existing `onSaveMany`. Summary grouping is untouched: same title + category already groups.

**Tech Stack:** React 19, TypeScript, Vitest + Testing Library (jsdom).

**Spec:** `docs/superpowers/specs/2026-12-05-continue-entry-design.md`

## Global Constraints

- Shown only when the editor was opened by stopping the timer (manual stop or auto-stop); never for "Add past entry" or editing.
- Lists all of today's entries (GMT+8 day of the draft's `entry.start`, via `dayKeyOf`), no count limit, deduped by `normKey(title)` + `normKey(category)`, newest-first, each group represented by its latest entry; deleted entries excluded.
- Tap saves immediately — no extra confirm, no form step.
- Copied: `title`, `category`, `tags`, `note`, `details`. New: `id`, `start`/`end`, `updatedAt`, `deleted: false`, `pending: true`.
- Paused timer (`draft.segments`): one entry per segment, all with the same copied info.
- UI copy in English; section label `Continue`; chip text `"<title> · <category> · <duration>"`, or `"<category> · <duration>"` when the title is blank; duration via `fmtDuration(durationMs(entry))`.
- No row when today has no options. No changes to summary, lists, CSV, or the database.

## Review Focus

- Today's entry with a blank work name — must still be offered, labelled by category, and copy an empty title. (Task 1 & 2 tests)
- Paused-and-resumed timer — tapping must save one entry per segment, not one spanning the pause. (Task 1 test)
- Timer started before midnight, stopped after — options come from the start day; yesterday's other entries never appear when started today. (Task 1 test)
- "Add past entry" sheet — must not show the row even though it is also a `mode: "new"` draft. (Task 2 test)
- Legacy entry without a category — not offered (category is required on every new entry). (Task 1 test; my call, recorded in the spec's builder section)

---

### Task 1: Pure helpers and the timer-draft flag

**Files:**
- Modify: `src/types.ts` (`EditorDraft`)
- Modify: `src/app/drafts.ts` (`segmentsDraft`, `stopDraft`)
- Modify: `src/lib/suggestions.ts`
- Modify: `src/features/Timer/entryForm.ts`
- Test: `src/lib/suggestions.test.ts`, `src/features/Timer/entryForm.test.ts`, `src/app/drafts.test.ts`

**Interfaces:**
- Produces:
  - `EditorDraft.fromTimer?: true` — set by `segmentsDraft` and by `stopDraft`'s no-active-time branch; `pastEntryDraft` leaves it unset. Doc comment: "Opened by stopping the timer: offers Continue."
  - `buildContinueOptions(entries: WorkEntry[], dayKey: string): WorkEntry[]` in `src/lib/suggestions.ts`.
  - `buildContinuedEntries(source: WorkEntry, draft: EditorDraft, now?: number, newId?: () => string): EntriesFormResult` in `src/features/Timer/entryForm.ts` (same defaults as `buildSegmentEntries`).

- [ ] **Step 1: Write failing tests**

`src/app/drafts.test.ts`:
- `stopDraft` for a single stretch, for multiple stretches, and for paused-straight-away all have `fromTimer: true`; `autoStopDraft` results too.
- `pastEntryDraft(now).fromTimer` is `undefined`.

`src/lib/suggestions.test.ts`, `describe("buildContinueOptions")`, day `"2026-12-03"` (use `dayKeyOf(fromGmt8(2026, 12, 3, 9))`):
- keeps one per title+category, the latest: two `"Deck"/"Consulting"` at 09:00 and 11:00 plus `" deck "/"consulting"` at 10:00 → one result, the 11:00 entry.
- different category, same title → two results.
- blank title `""`/`"Research"` → included.
- excludes `deleted: true`, entries with no/blank `category`, and an entry at `fromGmt8(2026, 12, 2, 23, 30)`.
- ordered newest-first by `start`.
- empty input → `[]`.

`src/features/Timer/entryForm.test.ts`, `describe("buildContinuedEntries")`, source `makeEntry({ id: "src", title: "Deck", category: "Consulting", tags: ["deck"], note: "v2", details: { client: ["ACME"] } })`, `now = 5`, `newId` returning `"n1"`, `"n2"`, … :
- plain draft `newEntryDraft(s, e)` → `ok: true`, one entry equal to `{ id: "n1", title: "Deck", category: "Consulting", tags: ["deck"], note: "v2", details: { client: ["ACME"] }, start: s, end: e, updatedAt: 5, deleted: false, pending: true }` (`toEqual`).
- `segmentsDraft([{start:a,end:b},{start:c,end:d}])` → two entries with ids `n1`,`n2`, spans `a–b` and `c–d`, same copied fields.
- source with `title: ""` → entry `title: ""`.
- draft with `end <= start` and no segments → `{ ok: false, error: "End must be after start." }`.
- returned `tags` is not the same array as `source.tags` (`not.toBe`).

- [ ] **Step 2: Run to see them fail**

Run: `npx vitest run src/lib/suggestions.test.ts src/features/Timer/entryForm.test.ts src/app/drafts.test.ts`
Expected: FAIL (functions not exported / `fromTimer` undefined).

- [ ] **Step 3: Implement**

- `buildContinueOptions`: filter (`!deleted`, `normKey(category)` non-empty, `dayKeyOf(start) === dayKey`), group by `` `${normKey(title)}\u0000${normKey(category)}` `` keeping the max `start`, sort with `byStartDesc` from `src/lib/entries.ts`.
- `buildContinuedEntries`: spans = `draft.segments ?? [{ start: draft.entry.start, end: draft.entry.end }]`; any span with `end <= start` → the error above; otherwise map spans to entries per the Global Constraints (copy `tags` with spread; keep `note`/`details` as on the source).
- Add `fromTimer` to `EditorDraft` and set it in `segmentsDraft` and `stopDraft`'s fallback.

- [ ] **Step 4: Run tests**

Run: `npx vitest run src/lib/suggestions.test.ts src/features/Timer/entryForm.test.ts src/app/drafts.test.ts`
Expected: PASS. Then `npm test` — all pass (existing `toEqual` assertions on drafts may need `fromTimer: true` added; update them, do not loosen them).

- [ ] **Step 5: Commit**

```bash
git add src/types.ts src/app/drafts.ts src/app/drafts.test.ts src/lib/suggestions.ts src/lib/suggestions.test.ts src/features/Timer/entryForm.ts src/features/Timer/entryForm.test.ts
git commit -m "feat: pick today's entries to continue and copy them onto stopped time"
```

---

### Task 2: Continue row in the entry editor

**Files:**
- Modify: `src/features/Timer/EntryEditor.tsx`
- Test: `src/features/Timer/EntryEditor.test.tsx`

**Interfaces:**
- Consumes: `buildContinueOptions`, `buildContinuedEntries`, `EditorDraft.fromTimer` (Task 1); `dayKeyOf`, `fmtDuration` from `src/lib/time.ts`; `durationMs` from `src/lib/entries.ts`.
- Produces: nothing new for other code; saves via the existing `onSaveMany(entries)`.

- [ ] **Step 1: Write failing tests** (`describe("EntryEditor: continue")`; extend `setup` to accept an `entries` override, default `history`)

Today entries: `makeEntry({ title: "Deck design", category: "Consulting", tags: ["deck"], note: "v2", start: fromGmt8(2026,12,3,7), end: fromGmt8(2026,12,3,8) })` and `makeEntry({ title: "", category: "Research", start: fromGmt8(2026,12,3,8), end: fromGmt8(2026,12,3,8,20) })`, plus the existing older `history`.

- timer draft `{ ...newEntryDraft(start, end), fromTimer: true }`: text `Continue` is shown; buttons named `"Deck design · Consulting · 1h"` and `"Research · 20m"` exist; no button for older-day entries (`"Planning"`-labelled chip absent). (Match exact `fmtDuration` output; adjust strings to what `fmtDuration` returns if they differ.)
- clicking `"Deck design · Consulting · 1h"` calls `onSaveMany` once with one entry matching `{ title: "Deck design", category: "Consulting", tags: ["deck"], note: "v2", start, end, pending: true }`; `onSave` not called.
- timer draft with `segments` (two) → click → `onSaveMany` gets two entries with the segment spans.
- `newEntryDraft(start, end)` without `fromTimer` (Add past entry) → `queryByText("Continue")` is null.
- `{ mode: "edit", entry: … }` → no Continue.
- timer draft, entries only from previous days → no Continue.

- [ ] **Step 2: Run to see them fail**

Run: `npx vitest run src/features/Timer/EntryEditor.test.tsx`
Expected: FAIL (no "Continue").

- [ ] **Step 3: Implement**

In `EntryEditor`, `useMemo` the options: `draft.fromTimer ? buildContinueOptions(entries, dayKeyOf(initial.start)) : []`. When non-empty, render right after the auto-stop hints and before the category field:

```tsx
<div className="field">
  <label>Continue</label>
  <div className="chips">{/* one <button type="button" className="chip"> per option */}</div>
</div>
```

On click: `buildContinuedEntries(option, draft)`; ok → `onSaveMany(result.entries)`, else `setError(result.error)`. Chip text per Global Constraints. Existing `.chip` styles suffice; no CSS change.

- [ ] **Step 4: Run tests, lint, build**

Run: `npm test && npm run lint && npm run build`
Expected: all pass, no lint errors, build succeeds.

- [ ] **Step 5: Check in the real app**

Run `npm run test:ui` (Playwright UI check) if it covers the editor; otherwise start `npm run dev`, create an entry, start and stop the timer, tap a Continue chip, and confirm the sheet closes, the new entry is in Today, and Summary shows one row with the combined time.

- [ ] **Step 6: Commit**

```bash
git add src/features/Timer/EntryEditor.tsx src/features/Timer/EntryEditor.test.tsx
git commit -m "feat: one-tap Continue from today's entries after stopping the timer"
```
