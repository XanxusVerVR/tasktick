// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { EntryRow } from "./EntryRow";
import { InlineAdd } from "./InlineAdd";
import { Sheet } from "./Sheet";
import { SwitchLine } from "./SwitchLine";
import { fromGmt8 } from "../lib/time";
import { makeEntry } from "../test/fixtures";

const entry = makeEntry({
  id: "a",
  title: "Deck design",
  category: "Consulting",
  tags: ["one", "two", "three", "four", "five"],
  start: fromGmt8(2026, 12, 3, 9),
  end: fromGmt8(2026, 12, 3, 10, 30),
  note: "remember this",
});

describe("EntryRow", () => {
  it("shows title, time range, category, duration, first three tags and a note marker", () => {
    render(<EntryRow entry={entry} onClick={() => {}} />);
    const row = screen.getByRole("button");
    expect(row).toHaveProperty("textContent", "Consulting09:00:00–10:30:00 · Deck designonetwothree+21h 30m📝");
  });

  it("calls onClick with the entry", () => {
    const onClick = vi.fn();
    render(<EntryRow entry={entry} onClick={onClick} />);
    fireEvent.click(screen.getByRole("button"));
    expect(onClick).toHaveBeenCalledWith(entry);
  });

  it("can be disabled", () => {
    const onClick = vi.fn();
    render(<EntryRow entry={entry} onClick={onClick} disabled />);
    fireEvent.click(screen.getByRole("button"));
    expect(onClick).not.toHaveBeenCalled();
  });

  it("is a static row without onClick", () => {
    const { container } = render(<EntryRow entry={entry} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(container.firstElementChild?.className).toBe("entry-row static");
  });

  it("compact with a date: no tags or note marker", () => {
    const { container } = render(<EntryRow entry={entry} showDate compact />);
    expect(container.textContent).toBe("Consulting2026-12-03 09:00:00–10:30:00 · Deck design1h 30m");
  });

  it("omits the category, tag chips and note marker when absent", () => {
    const bare = makeEntry({ title: "Bare", tags: [], start: entry.start, end: entry.start + 45 * 60_000 });
    const { container } = render(<EntryRow entry={bare} />);
    expect(container.textContent).toBe("Bare09:00:00–09:45:0045m");
    expect(container.querySelector(".chips")).toBeNull();
  });

  it("shows exactly three tags without a +N chip", () => {
    const three = { ...entry, tags: ["a", "b", "c"] };
    const { container } = render(<EntryRow entry={three} />);
    expect([...container.querySelectorAll(".chip")].map((c) => c.textContent)).toEqual(["a", "b", "c"]);
  });
});

describe("InlineAdd", () => {
  function setup() {
    const onAdd = vi.fn();
    render(<InlineAdd placeholder="New tag" onAdd={onAdd} />);
    const input = screen.getByPlaceholderText("New tag") as HTMLInputElement;
    return { onAdd, input, button: screen.getByRole("button", { name: "Add" }) };
  }

  it("adds the cleaned value on Enter and clears the field", () => {
    const { onAdd, input } = setup();
    fireEvent.change(input, { target: { value: "  urgent   fix " } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onAdd).toHaveBeenCalledWith("urgent fix");
    expect(input.value).toBe("");
  });

  it("adds on the Add button too", () => {
    const { onAdd, input, button } = setup();
    fireEvent.change(input, { target: { value: "ops" } });
    fireEvent.click(button);
    expect(onAdd).toHaveBeenCalledWith("ops");
  });

  it("ignores blank input and other keys", () => {
    const { onAdd, input, button } = setup();
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.click(button);
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.change(input, { target: { value: "ops" } });
    fireEvent.keyDown(input, { key: "a" });
    expect(onAdd).not.toHaveBeenCalled();
    expect(input.value).toBe("ops");
  });
});

describe("SwitchLine", () => {
  it("is a labelled toggle reporting its state", () => {
    const onToggle = vi.fn();
    const { rerender } = render(<SwitchLine label="Merge by category" on={false} onToggle={onToggle} />);
    const toggle = screen.getByRole("button", { name: "Merge by category" });
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    expect(toggle.className).toBe("switch");

    fireEvent.click(toggle);
    expect(onToggle).toHaveBeenCalledWith(true);

    rerender(<SwitchLine label="Merge by category" on onToggle={onToggle} />);
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    expect(toggle.className).toBe("switch on");
    fireEvent.click(toggle);
    expect(onToggle).toHaveBeenLastCalledWith(false);
  });
});

describe("Sheet", () => {
  it("is a modal dialog with a title, content and a close button", () => {
    const onClose = vi.fn();
    render(
      <Sheet title="Edit entry" onClose={onClose}>
        <p>Body</p>
      </Sheet>
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(screen.getByRole("heading", { name: "Edit entry" })).toBeTruthy();
    expect(screen.getByText("Body")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
