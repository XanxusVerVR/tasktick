// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { EntryEditor } from "./EntryEditor";
import { DEFAULT_SETTINGS, type EditorDraft, type Settings } from "../../types";
import { newEntryDraft } from "../../app/drafts";
import { fromGmt8 } from "../../lib/time";
import { makeEntry } from "../../test/fixtures";

const NOW = fromGmt8(2026, 12, 3, 12);
const start = fromGmt8(2026, 12, 3, 9);
const end = fromGmt8(2026, 12, 3, 10, 30);

const history = [
  makeEntry({ title: "Deck design", category: "Client A", tags: ["deck", "client"], start: start - 86400e3 }),
  makeEntry({ title: "Deck design", category: "Client A", tags: ["deck"], start: start - 2 * 86400e3 }),
  makeEntry({ title: "Planning", tags: ["ops"], start: start - 3 * 86400e3 }),
];

function setup(
  draft: EditorDraft = newEntryDraft(start, end),
  settings: Settings = { ...DEFAULT_SETTINGS, categoryName: "Client", categoryOptions: ["Client A", "Internal"] }
) {
  const onSave = vi.fn();
  const onDelete = vi.fn();
  const onClose = vi.fn();
  render(
    <EntryEditor
      draft={draft}
      entries={history}
      settings={settings}
      onSave={onSave}
      onDelete={onDelete}
      onClose={onClose}
    />
  );
  const field = (placeholder: string) => screen.getByPlaceholderText(placeholder) as HTMLInputElement;
  const category = () => screen.getByLabelText("Category") as HTMLSelectElement;
  const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }));
  return { onSave, onDelete, onClose, field, category, save };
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

  it("puts the most recently used category first and preselects it", () => {
    const { category } = setup();
    expect([...category().options].map((option) => option.textContent)).toEqual([
      "Select category",
      "Client A",
      "Internal",
    ]);
    expect(category().value).toBe("Client A");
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
    expect(onSave.mock.calls[0][0]).toMatchObject({ title: "", category: "Client A" });
  });

  it("picking a suggestion fills in its last category", () => {
    const { field, category } = setup();
    fireEvent.change(field("Work name"), { target: { value: "deck" } });
    fireEvent.click(document.querySelector(".suggest-row") as HTMLElement);
    expect(field("Work name").value).toBe("Deck design");
    expect(category().value).toBe("Client A");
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
    setup(newEntryDraft(start, end, true));
    expect(document.querySelector(".hint")?.textContent).toBe(
      "Timer auto-stopped after 8 hours. Adjust the end time if it actually ended earlier."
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
