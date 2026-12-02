// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { TitleCombobox } from "./TitleCombobox";
import type { TitleSuggestion } from "../../lib/suggestions";

const item = (title: string, lastCategory = "", count = 1): TitleSuggestion => ({
  title,
  count,
  recentCount: count,
  lastCategory,
  lastUsedAt: 0,
});
const history = [item("Code review", "Eng", 5), item("Review notes", "", 3), item("Lunch", "", 9)];

function setup(initial = "") {
  const onPick = vi.fn();
  const onChange = vi.fn();
  function Harness() {
    const [value, setValue] = useState(initial);
    return (
      <TitleCombobox
        value={value}
        onChange={(next) => {
          onChange(next);
          setValue(next);
        }}
        history={history}
        onPick={onPick}
      />
    );
  }
  render(<Harness />);
  const input = screen.getByPlaceholderText("Work name") as HTMLInputElement;
  return { input, onPick, onChange };
}

const options = () => screen.queryAllByRole("option").map((o) => o.querySelector(".suggest-title")?.textContent);
const selected = () =>
  screen.queryAllByRole("option").find((o) => o.getAttribute("aria-selected") === "true")
    ?.querySelector(".suggest-title")?.textContent;

describe("TitleCombobox", () => {
  it("is closed until focused, then lists history", () => {
    const { input } = setup();
    expect(screen.queryByRole("listbox")).toBeNull();
    fireEvent.focus(input);
    expect(options()).toEqual(["Code review", "Review notes", "Lunch"]);
    expect(selected()).toBe("Code review");
  });

  it("shows category and use count", () => {
    const { input } = setup();
    fireEvent.focus(input);
    expect(screen.getAllByRole("option")[0].textContent).toBe("Code reviewEng · 5×");
    expect(screen.getAllByRole("option")[1].textContent).toBe("Review notes3×");
  });

  it("filters as you type, best match first", () => {
    const { input } = setup();
    fireEvent.change(input, { target: { value: "rev" } });
    expect(options()).toEqual(["Review notes", "Code review"]);
  });

  it("hides the list when nothing matches", () => {
    const { input } = setup();
    fireEvent.change(input, { target: { value: "zzz" } });
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("moves the highlight with the arrow keys, wrapping around", () => {
    const { input } = setup();
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(selected()).toBe("Review notes");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(selected()).toBe("Code review");
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(selected()).toBe("Lunch");
  });

  it("Enter picks the highlighted suggestion and closes", () => {
    const { input, onPick, onChange } = setup();
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onChange).toHaveBeenLastCalledWith("Review notes");
    expect(onPick).toHaveBeenCalledWith(history[1]);
    expect(input.value).toBe("Review notes");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("clicking a suggestion picks it", () => {
    const { input, onPick } = setup();
    fireEvent.focus(input);
    fireEvent.click(screen.getAllByRole("option")[2]);
    expect(onPick).toHaveBeenCalledWith(history[2]);
    expect(input.value).toBe("Lunch");
  });

  it("hovering moves the highlight", () => {
    const { input } = setup();
    fireEvent.focus(input);
    fireEvent.mouseEnter(screen.getAllByRole("option")[2]);
    expect(selected()).toBe("Lunch");
  });

  it("Escape closes; ArrowDown reopens", () => {
    const { input } = setup();
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(screen.getByRole("listbox")).toBeTruthy();
  });

  it("typing resets the highlight to the first match", () => {
    const { input } = setup();
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.change(input, { target: { value: "re" } });
    expect(selected()).toBe(options()[0]);
  });

  it("Enter with the list closed does not pick anything", () => {
    const { input, onPick } = setup("Lunch");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onPick).not.toHaveBeenCalled();
  });
});
