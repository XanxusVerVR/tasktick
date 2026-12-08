// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { EntryEditor } from "./EntryEditor";
import { DEFAULT_SETTINGS, type EditorDraft, type Settings, type WorkEntry } from "../../types";
import { newEntryDraft, segmentsDraft } from "../../app/drafts";
import { fromGmt8 } from "../../lib/time";
import { makeEntry } from "../../test/fixtures";

const NOW = fromGmt8(2026, 12, 3, 12);
const start = fromGmt8(2026, 12, 3, 9);
const end = fromGmt8(2026, 12, 3, 10, 30);

const history = [
  makeEntry({ title: "Deck design", category: "Consulting", tags: ["deck", "client"], start: start - 86400e3 }),
  makeEntry({ title: "Deck design", category: "Consulting", tags: ["deck"], start: start - 2 * 86400e3 }),
  makeEntry({ title: "Planning", tags: ["ops"], start: start - 3 * 86400e3 }),
];

function setup(
  draft: EditorDraft = newEntryDraft(start, end),
  settings: Settings = { ...DEFAULT_SETTINGS, categoryName: "Client", categoryOptions: ["Consulting", "Internal"] },
  entries: WorkEntry[] = history
) {
  const onSave = vi.fn();
  const onSaveMany = vi.fn();
  const onDelete = vi.fn();
  const onClose = vi.fn();
  render(
    <EntryEditor
      draft={draft}
      entries={entries}
      settings={settings}
      onSave={onSave}
      onSaveMany={onSaveMany}
      onDelete={onDelete}
      onClose={onClose}
    />
  );
  const field = (placeholder: string) => screen.getByPlaceholderText(placeholder) as HTMLInputElement;
  const category = () => screen.getByLabelText("Category") as HTMLSelectElement;
  const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }));
  return { onSave, onSaveMany, onDelete, onClose, field, category, save };
}

const chip = (name: string) => screen.getByRole("button", { name });
const error = () => document.querySelector(".error")?.textContent ?? null;
const duration = () => [...document.querySelectorAll(".muted.small")].map((el) => el.textContent).find((t) => t?.startsWith("Duration"));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.spyOn(crypto, "randomUUID").mockReturnValue("00000000-0000-4000-8000-00000000abcd");
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("EntryEditor: new entry", () => {
  it("labels the work name as optional and the category as required", () => {
    setup();
    expect(screen.getByRole("heading").textContent).toBe("What were you working on?");
    expect(screen.getByText("Client (required)")).toBeTruthy();
    expect(screen.getByText("Work name (optional)")).toBeTruthy();
    expect(duration()).toBe("Duration: 1h 30m");
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
  });

  it.each([
    ["empty", ""],
    ["blank", "   "],
    ["missing", null as unknown as string],
  ])("names the category field 'Category' when the custom name is %s", (_, categoryName) => {
    setup(newEntryDraft(start, end), { ...DEFAULT_SETTINGS, categoryName, categoryOptions: ["Consulting"] });
    expect(screen.getByText("Category (required)")).toBeTruthy();
  });

  it("puts the most recently used category first and preselects it", () => {
    const { category } = setup();
    expect([...category().options].map((option) => option.textContent)).toEqual([
      "Select category",
      "Consulting",
      "Internal",
      "New category…",
    ]);
    expect(category().value).toBe("Consulting");
  });

  it("adds a new category from the dropdown", () => {
    const { field, category, save, onSave } = setup();
    fireEvent.change(category(), { target: { value: "\u0000new" } });
    // Nothing is selected until the new name is added.
    save();
    expect(onSave).not.toHaveBeenCalled();
    expect(error()).toBe("Category is required.");

    fireEvent.change(field("New category"), { target: { value: "  Customer   Support " } });
    fireEvent.keyDown(field("New category"), { key: "Enter" });
    expect(category().value).toBe("Customer Support");
    expect(screen.queryByPlaceholderText("New category")).toBeNull();
    save();
    expect(onSave.mock.calls[0][0]).toMatchObject({ category: "Customer Support" });
  });

  it("reuses an existing spelling when the new category is already listed", () => {
    const { field, category } = setup();
    fireEvent.change(category(), { target: { value: "\u0000new" } });
    fireEvent.change(field("New category"), { target: { value: "internal" } });
    fireEvent.keyDown(field("New category"), { key: "Enter" });
    expect(category().value).toBe("Internal");
  });

  it("with no categories yet, preselects nothing and offers only a new one", () => {
    render(
      <EntryEditor
        draft={newEntryDraft(start, end)}
        entries={[]}
        settings={DEFAULT_SETTINGS}
        onSave={vi.fn()}
        onSaveMany={vi.fn()}
        onClose={vi.fn()}
      />
    );
    const select = screen.getByLabelText("Category") as HTMLSelectElement;
    expect(select.value).toBe("");
    expect([...select.options].map((option) => option.textContent)).toEqual([
      "Select category",
      "New category…",
    ]);
  });

  it("saves a complete entry", () => {
    const { field, category, save, onSave } = setup();
    fireEvent.change(category(), { target: { value: "Internal" } });
    fireEvent.change(field("Work name"), { target: { value: "  Write   docs " } });
    fireEvent.click(chip("ops"));
    fireEvent.change(field("New tag"), { target: { value: "draft" } });
    fireEvent.keyDown(field("New tag"), { key: "Enter" });
    fireEvent.change(field("Anything worth remembering"), { target: { value: " first pass " } });
    save();

    expect(onSave).toHaveBeenCalledWith({
      id: "00000000-0000-4000-8000-00000000abcd",
      title: "Write docs",
      category: "Internal",
      tags: ["ops", "draft"],
      note: "first pass",
      details: undefined,
      start,
      end,
      updatedAt: NOW,
      deleted: false,
      pending: true,
    });
  });

  it("saves with an empty work name", () => {
    const { field, save, onSave } = setup();
    fireEvent.change(field("Work name"), { target: { value: "   " } });
    save();
    expect(onSave.mock.calls[0][0]).toMatchObject({ title: "", category: "Consulting" });
  });

  it("picking a suggestion fills in its last category", () => {
    const { field, category } = setup();
    fireEvent.change(field("Work name"), { target: { value: "deck" } });
    fireEvent.click(document.querySelector(".suggest-row") as HTMLElement);
    expect(field("Work name").value).toBe("Deck design");
    expect(category().value).toBe("Consulting");
  });

  it("refuses to save without a category", () => {
    const { category, save, onSave } = setup();
    fireEvent.change(category(), { target: { value: "" } });
    save();
    expect(onSave).not.toHaveBeenCalled();
    expect(error()).toBe("Category is required.");
  });

  it("offers the most used tags and toggles them", () => {
    setup();
    const pool = [...document.querySelectorAll(".field .chips")].at(-1)!;
    expect([...pool.querySelectorAll(".chip")].map((c) => c.textContent)).toEqual(["deck", "client", "ops"]);

    fireEvent.click(chip("deck"));
    expect(chip("deck ×")).toBeTruthy();
    fireEvent.click(chip("deck ×"));
    expect(screen.queryByRole("button", { name: "deck ×" })).toBeNull();
  });

  it("does not add a tag twice, ignoring case", () => {
    const { field, save, onSave } = setup();
    for (const value of ["Ops", "ops", "OPS"]) {
      fireEvent.change(field("New tag"), { target: { value } });
      fireEvent.keyDown(field("New tag"), { key: "Enter" });
    }
    fireEvent.click(chip("ops")); // same tag from the pool removes it
    save();
    expect(onSave.mock.calls[0][0].tags).toEqual([]);
  });

  it.each([
    ["with end before start", { end: "2026-12-03T08:00:00" }, "End must be after start."],
    ["with a cleared start", { start: "" }, "Start and end times are required."],
  ])("refuses to save %s", (_name, times: { start?: string; end?: string }, message) => {
    const { field, save, onSave } = setup();
    fireEvent.change(field("Work name"), { target: { value: "X" } });
    const [startInput, endInput] = document.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]');
    if (times.start !== undefined) fireEvent.change(startInput, { target: { value: times.start } });
    if (times.end !== undefined) fireEvent.change(endInput, { target: { value: times.end } });
    save();
    expect(onSave).not.toHaveBeenCalled();
    expect(error()).toBe(message);
  });

  it("updates the duration as the times change", () => {
    setup();
    const [, endInput] = document.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]');
    fireEvent.change(endInput, { target: { value: "2026-12-03T11:15:00" } });
    expect(duration()).toBe("Duration: 2h 15m");
  });

  it("explains an auto-stopped timer", () => {
    setup(newEntryDraft(start, end, "limit"));
    expect(document.querySelector(".hint")?.textContent).toBe(
      "Timer auto-stopped after 8 hours. Adjust the end time if it actually ended earlier."
    );
  });

  it("saves a paused-and-resumed timer as one entry per stretch", () => {
    const later = { start: start + 3 * 3600e3, end: start + 4 * 3600e3 };
    const draft = { ...newEntryDraft(start, later.end), segments: [{ start, end }, later] };
    const { field, save, onSave, onSaveMany } = setup(draft);
    expect(document.querySelectorAll('input[type="datetime-local"]')).toHaveLength(0);
    expect([...document.querySelectorAll(".segment-list li")].map((li) => li.textContent)).toHaveLength(2);
    expect(duration()).toBe("Duration: 2h 30m");

    fireEvent.change(field("Work name"), { target: { value: "Docs" } });
    save();
    expect(onSave).not.toHaveBeenCalled();
    const saved = onSaveMany.mock.calls[0][0];
    expect(saved).toHaveLength(2);
    expect(saved.map((e: { start: number; end: number }) => [e.start, e.end])).toEqual([
      [start, end],
      [later.start, later.end],
    ]);
    expect(saved[0]).toMatchObject({ title: "Docs", category: "Consulting", pending: true });
  });

  it("explains a timer auto-stopped while paused", () => {
    setup(newEntryDraft(start, end, "paused"));
    expect(document.querySelector(".hint")?.textContent).toBe(
      "Timer auto-stopped after being paused for 8 hours. Only the time before the pause is kept."
    );
  });

  it("closes without saving", () => {
    const { onClose, onSave } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
  });
});

describe("EntryEditor: editing", () => {
  const existing = makeEntry({
    id: "keep",
    title: "Planning",
    category: "Internal",
    tags: ["ops"],
    note: "Q1",
    start,
    end,
    updatedAt: 5,
  });

  it("starts from the entry's values and keeps its id", () => {
    const { field, category, save, onSave } = setup({ mode: "edit", entry: existing });
    expect(screen.getByRole("heading").textContent).toBe("Edit entry");
    expect(field("Work name").value).toBe("Planning");
    expect(category().value).toBe("Internal");
    expect(field("Anything worth remembering").value).toBe("Q1");
    save();
    expect(onSave.mock.calls[0][0]).toMatchObject({ id: "keep", title: "Planning", category: "Internal", tags: ["ops"], updatedAt: NOW });
  });

  it("keeps a category that is not in the options list", () => {
    const other = { ...existing, category: "Legacy" };
    const { category } = setup({ mode: "edit", entry: other });
    expect(category().value).toBe("Legacy");
    expect([...category().options].map((option) => option.textContent)).toContain("Legacy");
  });

  it("leaves an entry without a category unset instead of guessing one", () => {
    const uncategorized = { ...existing, category: undefined };
    const { category, save, onSave } = setup({ mode: "edit", entry: uncategorized });
    expect(category().value).toBe("");
    save();
    expect(onSave).not.toHaveBeenCalled();
    expect(error()).toBe("Category is required.");
  });

  it("deletes only after confirmation", () => {
    const confirm = vi.spyOn(window, "confirm");
    const { onDelete } = setup({ mode: "edit", entry: existing });

    confirm.mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(onDelete).not.toHaveBeenCalled();

    confirm.mockReturnValueOnce(true);
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(onDelete).toHaveBeenCalledWith(existing);
  });
});

describe("EntryEditor: details", () => {
  const dev = (days: number, details: Record<string, string[]>, extra = {}) =>
    makeEntry({ category: "Dev", start: start - days * 86400e3, details, ...extra });
  const devHistory = [
    dev(1, { app: ["Admin"], people: ["Amy", "Bob"] }),
    dev(2, { app: ["App A"], environment: ["Test"] }),
    makeEntry({ category: "Meeting", start: start - 86400e3, details: { client: ["Acme"], mode: ["Remote"] } }),
    makeEntry({ category: "Empty", start: start - 3 * 86400e3 }),
  ];

  function setupDetails(draft: EditorDraft = newEntryDraft(start, end)) {
    const onSave = vi.fn();
    render(
      <EntryEditor
        draft={draft}
        entries={devHistory}
        settings={DEFAULT_SETTINGS}
        onSave={onSave}
        onSaveMany={vi.fn()}
        onClose={vi.fn()}
      />
    );
    const category = () => screen.getByLabelText("Category") as HTMLSelectElement;
    const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const saved = () => onSave.mock.calls.at(-1)?.[0];
    return { category, save, saved, onSave };
  }

  const fieldLabels = () =>
    [...document.querySelectorAll(".detail-field > label")].map((label) => label.textContent);
  const value = (field: string, name: string) =>
    screen.getByRole("button", { name: `${field}: ${name}` });

  it("shows the category's fields and fills in its last values", () => {
    const { category, save, saved } = setupDetails();
    expect(category().value).toBe("Dev");
    expect(fieldLabels()).toEqual(["Environment", "People", "App"]);
    expect(value("App", "Admin").getAttribute("aria-pressed")).toBe("true");
    expect(value("App", "App A").getAttribute("aria-pressed")).toBe("false");
    save();
    expect(saved().details).toEqual({ app: ["Admin"], people: ["Amy", "Bob"] });
  });

  it("selects several values in one field", () => {
    const { save, saved } = setupDetails();
    fireEvent.click(value("App", "App A"));
    fireEvent.click(value("People", "Amy"));
    save();
    expect(saved().details).toEqual({ app: ["Admin", "App A"], people: ["Bob"] });
  });

  it("adds a new value to a field", () => {
    const { save, saved } = setupDetails();
    expect(screen.queryByPlaceholderText("New people")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add people" }));
    const input = screen.getByPlaceholderText("New people") as HTMLInputElement;
    fireEvent.change(input, { target: { value: " Cara " } });
    fireEvent.keyDown(input, { key: "Enter" });
    save();
    expect(saved().details.people).toEqual(["Amy", "Bob", "Cara"]);
  });

  it("refills for a newly picked category until the details are changed by hand", () => {
    const { category, save, saved } = setupDetails();
    fireEvent.change(category(), { target: { value: "Meeting" } });
    expect(fieldLabels()).toEqual(["Client", "Mode"]);
    save();
    expect(saved().details).toEqual({ client: ["Acme"], mode: ["Remote"] });

    fireEvent.click(value("Mode", "Remote"));
    fireEvent.change(category(), { target: { value: "Dev" } });
    save();
    expect(saved().details).toEqual({ client: ["Acme"] });
    // A field with a value stays visible even if the category does not use it.
    expect(fieldLabels()).toEqual(["Environment", "Client", "People", "App"]);
  });

  it("keeps the other fields under More fields", () => {
    setupDetails();
    expect(screen.queryByPlaceholderText("New location")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "More fields" }));
    expect(fieldLabels()).toEqual(["Location", "Environment", "Client", "People", "App", "Mode"]);
    expect(value("Client", "Acme")).toBeTruthy();
    // A field with nothing to pick yet offers the text field straight away.
    expect(screen.getByPlaceholderText("New location")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "More fields" })).toBeNull();
  });

  it("a category without history shows only More fields", () => {
    const { category } = setupDetails();
    fireEvent.change(category(), { target: { value: "Empty" } });
    expect(fieldLabels()).toEqual([]);
    expect(screen.getByRole("button", { name: "More fields" })).toBeTruthy();
  });

  it("editing keeps the entry's own details instead of filling in", () => {
    const existing = makeEntry({ id: "old", category: "Dev", start, end, details: { location: ["Home"] } });
    const { save, saved } = setupDetails({ mode: "edit", entry: existing });
    expect(fieldLabels()).toEqual(["Location", "Environment", "People", "App"]);
    expect(value("App", "Admin").getAttribute("aria-pressed")).toBe("false");
    save();
    expect(saved().details).toEqual({ location: ["Home"] });
  });
});

describe("EntryEditor: continue", () => {
  const settings = { ...DEFAULT_SETTINGS, categoryOptions: ["Consulting"] };
  const today = [
    ...history,
    makeEntry({
      title: "Deck design",
      category: "Consulting",
      tags: ["deck"],
      note: "v2",
      start: fromGmt8(2026, 12, 3, 7),
      end: fromGmt8(2026, 12, 3, 8),
    }),
    makeEntry({ title: "", category: "Research", start: fromGmt8(2026, 12, 3, 8), end: fromGmt8(2026, 12, 3, 8, 20) }),
  ];
  const timerDraft = (): EditorDraft => ({ ...newEntryDraft(start, end), fromTimer: true });

  it("offers today's entries after stopping the timer", () => {
    setup(timerDraft(), settings, today);
    expect(screen.getByText("Continue")).toBeTruthy();
    expect(chip("Deck design · Consulting · 1h 00m")).toBeTruthy();
    expect(chip("Research · 20m")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Planning/ })).toBeNull();
  });

  it("saves the stopped time with the tapped entry's info in one tap", () => {
    const { onSave, onSaveMany } = setup(timerDraft(), settings, today);
    fireEvent.click(chip("Deck design · Consulting · 1h 00m"));
    expect(onSave).not.toHaveBeenCalled();
    expect(onSaveMany).toHaveBeenCalledTimes(1);
    const saved = onSaveMany.mock.calls[0][0];
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      title: "Deck design",
      category: "Consulting",
      tags: ["deck"],
      note: "v2",
      start,
      end,
      pending: true,
    });
  });

  it("saves one entry per stretch of a paused timer", () => {
    const segments = [
      { start, end: start + 600e3 },
      { start: end - 600e3, end },
    ];
    const { onSaveMany } = setup(segmentsDraft(segments), settings, today);
    fireEvent.click(chip("Research · 20m"));
    const saved = onSaveMany.mock.calls[0][0];
    expect(saved.map((e: WorkEntry) => [e.start, e.end, e.category])).toEqual([
      [start, start + 600e3, "Research"],
      [end - 600e3, end, "Research"],
    ]);
  });

  it("uses start and end times edited before tapping", () => {
    const { onSaveMany } = setup(timerDraft(), settings, today);
    const [, endInput] = document.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]');
    fireEvent.change(endInput, { target: { value: "2026-12-03T10:00:00" } });
    fireEvent.click(chip("Research · 20m"));
    expect(onSaveMany.mock.calls[0][0][0]).toMatchObject({ start, end: fromGmt8(2026, 12, 3, 10) });
  });

  it("refuses edited times that end before they start", () => {
    const { onSaveMany } = setup(timerDraft(), settings, today);
    const [, endInput] = document.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]');
    fireEvent.change(endInput, { target: { value: "2026-12-03T08:00:00" } });
    fireEvent.click(chip("Research · 20m"));
    expect(onSaveMany).not.toHaveBeenCalled();
    const row = screen.getByText("Continue").closest(".field");
    expect(row?.querySelector(".error")?.textContent).toBe("End must be after start.");
    expect(document.querySelectorAll(".error")).toHaveLength(1);
  });

  it("is not offered for Add past entry, editing, or a day with no entries", () => {
    setup(newEntryDraft(start, end), settings, today);
    expect(screen.queryByText("Continue")).toBeNull();
    cleanup();
    setup({ mode: "edit", entry: today[3] }, settings, today);
    expect(screen.queryByText("Continue")).toBeNull();
    cleanup();
    setup(timerDraft(), settings, history);
    expect(screen.queryByText("Continue")).toBeNull();
  });
});

describe("EntryEditor timer notes", () => {
  const settings = { ...DEFAULT_SETTINGS, categoryOptions: ["Consulting"] };
  const source = makeEntry({
    title: "Deck",
    category: "Consulting",
    note: "old",
    start: fromGmt8(2026, 12, 3, 7),
    end: fromGmt8(2026, 12, 3, 8),
  });
  const segments = [
    { start, end: start + 600e3 },
    { start: end - 600e3, end },
  ];
  const single = (): EditorDraft => {
    const draft = segmentsDraft([{ start, end }]);
    return { ...draft, entry: { ...draft.entry, note: "09:10 new" } };
  };
  const split = (): EditorDraft => ({ ...segmentsDraft(segments), segmentNotes: ["09:01 a", ""] });
  const notes = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls[0][0].map((e: WorkEntry) => e.note);
  const continueDeck = () => fireEvent.click(chip("Deck · Consulting · 1h 00m"));

  it("shows and saves one note per stretch", () => {
    const { onSaveMany, save } = setup(split(), settings, [source]);
    const areas = [...document.querySelectorAll("textarea")];
    expect(areas.map((area) => area.value)).toEqual(["09:01 a", ""]);
    fireEvent.change(areas[1], { target: { value: "10:25 b" } });
    save();
    expect(notes(onSaveMany)).toEqual(["09:01 a", "10:25 b"]);
  });

  it("keeps one shared note when none were taken while running", () => {
    const { onSaveMany, save } = setup(segmentsDraft(segments), settings, [source]);
    const areas = [...document.querySelectorAll("textarea")];
    expect(areas).toHaveLength(1);
    fireEvent.change(areas[0], { target: { value: "both" } });
    save();
    expect(notes(onSaveMany)).toEqual(["both", "both"]);
  });

  it("Continue uses this timer's note over the copied one", () => {
    const { onSaveMany } = setup(single(), settings, [source]);
    continueDeck();
    expect(notes(onSaveMany)).toEqual(["09:10 new"]);
  });

  it("Continue keeps notes on their own stretch", () => {
    const { onSaveMany } = setup(split(), settings, [source]);
    continueDeck();
    expect(notes(onSaveMany)).toEqual(["09:01 a", undefined]);
  });

  it("Continue copies the old note once this timer's is cleared", () => {
    const { onSaveMany } = setup(single(), settings, [source]);
    fireEvent.change(document.querySelector("textarea")!, { target: { value: " " } });
    continueDeck();
    expect(notes(onSaveMany)).toEqual(["old"]);
  });
});
