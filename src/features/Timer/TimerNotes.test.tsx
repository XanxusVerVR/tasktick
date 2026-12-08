// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { useEffect, useState } from "react";
import { TimerNotes } from "./TimerNotes";
import type { Running } from "../../types";
import { fromGmt8 } from "../../lib/time";

const NOW = fromGmt8(2026, 12, 9, 14, 32);
const base: Running = { startedAt: NOW, segments: [], resumedAt: NOW };
const latest: { running: Running } = { running: base };

function Host({ initial, readOnly }: { initial: Running; readOnly?: boolean }) {
  const [running, setRunning] = useState(initial);
  useEffect(() => {
    latest.running = running;
  }, [running]);
  return (
    <TimerNotes running={running} readOnly={readOnly} onChange={(patch) => setRunning({ ...running, ...patch })} />
  );
}

const input = () => screen.getByLabelText("New note") as HTMLInputElement;
const rows = () => [...document.querySelectorAll(".timer-note")].map((el) => el.textContent);
const type = (value: string) => fireEvent.change(input(), { target: { value } });
const two = { ...base, notes: [{ at: NOW, text: "one" }, { at: NOW + 60_000, text: "two" }] };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("TimerNotes", () => {
  it("keeps half-typed text on the timer", () => {
    render(<Host initial={base} />);
    type("half");
    expect(latest.running.noteDraft).toEqual({ at: NOW, text: "half" });
    expect(input().value).toBe("half");
  });

  it("Enter adds a timed note and clears the input", () => {
    render(<Host initial={base} />);
    type("  login   fails ");
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(latest.running.notes).toEqual([{ at: NOW, text: "login fails" }]);
    expect(latest.running.noteDraft).toBeUndefined();
    expect(input().value).toBe("");
    expect(rows()).toEqual(["14:32login fails×"]);
  });

  it("Enter that confirms an IME composition does not add", () => {
    render(<Host initial={base} />);
    type("ㄎㄜ");
    fireEvent.keyDown(input(), { key: "Enter", isComposing: true });
    // Safari ends the composition first and only marks the key with 229.
    fireEvent.keyDown(input(), { key: "Enter", keyCode: 229 });
    expect(latest.running.notes).toBeUndefined();
    expect(input().value).toBe("ㄎㄜ");
  });

  it("ignores a blank note", () => {
    render(<Host initial={base} />);
    type("  ");
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(latest.running.notes).toBeUndefined();
  });

  it("lists newest first and deletes the tapped one", () => {
    render(<Host initial={two} />);
    expect(rows()).toEqual(["14:33two×", "14:32one×"]);
    fireEvent.click(screen.getByRole("button", { name: "Delete note: two" }));
    expect(latest.running.notes).toEqual([{ at: NOW, text: "one" }]);
  });

  it("edits a note's text as typed, keeping its time", () => {
    render(<Host initial={two} />);
    fireEvent.click(screen.getByRole("button", { name: "one" }));
    const edit = screen.getByLabelText("Edit note");
    fireEvent.change(edit, { target: { value: "uno" } });
    expect(latest.running.notes?.[0]).toEqual({ at: NOW, text: "uno" });
    fireEvent.keyDown(edit, { key: "Enter" });
    expect(screen.queryByLabelText("Edit note")).toBeNull();
    expect(rows()).toEqual(["14:33two×", "14:32uno×"]);
  });

  it("removes a note edited down to nothing", () => {
    render(<Host initial={two} />);
    fireEvent.click(screen.getByRole("button", { name: "one" }));
    const edit = screen.getByLabelText("Edit note");
    fireEvent.change(edit, { target: { value: "" } });
    fireEvent.blur(edit);
    expect(rows()).toEqual(["14:33two×"]);
  });

  it("read-only: shows notes without any way to change them", () => {
    render(<Host initial={two} readOnly />);
    expect(rows()).toEqual(["14:33two", "14:32one"]);
    expect(screen.queryByLabelText("New note")).toBeNull();
    expect(screen.queryAllByRole("button")).toEqual([]);
  });
});
