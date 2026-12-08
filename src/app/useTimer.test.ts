// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useTimer } from "./useTimer";
import { AUTO_STOP_MS } from "../lib/time";

const T0 = 1_800_000_000_000;
const stored = () => localStorage.getItem("tasktick-running");

function setup() {
  const openEditor = vi.fn();
  const hook = renderHook(() => useTimer(openEditor));
  return { openEditor, hook, timer: () => hook.result.current };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useTimer", () => {
  it("starts idle", () => {
    expect(setup().timer().running).toBeNull();
  });

  it("start records the start time and persists it", () => {
    const { timer } = setup();
    act(() => timer().start());
    expect(timer().running).toEqual({ startedAt: T0, segments: [], resumedAt: T0 });
    expect(JSON.parse(stored()!)).toEqual({ startedAt: T0, segments: [], resumedAt: T0 });
  });

  it("stop clears the timer and opens a draft for the elapsed range", () => {
    const { timer, openEditor } = setup();
    act(() => timer().start());
    act(() => timer().stop(T0 + 25 * 60_000));
    expect(timer().running).toBeNull();
    expect(stored()).toBeNull();
    expect(openEditor).toHaveBeenCalledWith({
      mode: "new",
      fromTimer: true,
      entry: expect.objectContaining({ start: T0, end: T0 + 25 * 60_000, id: "" }),
    });
  });

  it("stop does nothing when idle", () => {
    const { timer, openEditor } = setup();
    act(() => timer().stop(T0));
    expect(openEditor).not.toHaveBeenCalled();
  });

  it("pause closes a stretch; stopping after resume saves each stretch at its real time", () => {
    const { timer, openEditor } = setup();
    act(() => timer().start());
    act(() => vi.advanceTimersByTime(10 * 60_000));
    act(() => timer().pause());
    expect(timer().running).toEqual({
      startedAt: T0,
      segments: [{ start: T0, end: T0 + 10 * 60_000 }],
      resumedAt: null,
    });
    // Only the periodic auto-stop check remains; the clock tick is gone.
    expect(vi.getTimerCount()).toBe(1);

    act(() => vi.advanceTimersByTime(20 * 60_000));
    act(() => timer().resume());
    act(() => vi.advanceTimersByTime(5 * 60_000));
    act(() => timer().stop(T0 + 35 * 60_000));
    expect(openEditor.mock.calls[0][0]).toMatchObject({
      segments: [
        { start: T0, end: T0 + 10 * 60_000 },
        { start: T0 + 30 * 60_000, end: T0 + 35 * 60_000 },
      ],
      entry: { start: T0, end: T0 + 35 * 60_000 },
    });
  });

  it("stops while paused at the pause time", () => {
    const { timer, openEditor } = setup();
    act(() => timer().start());
    act(() => vi.advanceTimersByTime(30 * 60_000));
    act(() => timer().pause());
    act(() => vi.advanceTimersByTime(3 * 60 * 60_000));
    act(() => timer().stop(T0 + 4 * 60 * 60_000));
    expect(openEditor.mock.calls[0][0].segments).toBeUndefined();
    expect(openEditor.mock.calls[0][0].entry).toMatchObject({
      start: T0,
      end: T0 + 30 * 60_000,
    });
  });

  it("does nothing when pausing an idle or already paused timer", () => {
    const { timer } = setup();
    act(() => timer().pause());
    expect(timer().running).toBeNull();
    act(() => timer().start());
    act(() => timer().pause());
    const paused = timer().running;
    act(() => timer().pause());
    expect(timer().running).toBe(paused);
  });

  it("auto-stops at the active-time limit, capping the entry", () => {
    const { timer, openEditor } = setup();
    act(() => timer().start());

    act(() => vi.advanceTimersByTime(AUTO_STOP_MS - 30_000));
    expect(openEditor).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(60_000));
    expect(timer().running).toBeNull();
    expect(stored()).toBeNull();
    expect(openEditor).toHaveBeenCalledTimes(1);
    expect(openEditor.mock.calls[0][0]).toMatchObject({
      autoStopped: "limit",
      entry: { start: T0, end: T0 + AUTO_STOP_MS },
    });
  });

  it("counts only active time towards the limit", () => {
    const { timer, openEditor } = setup();
    act(() => timer().start());
    act(() => vi.advanceTimersByTime(4 * 60 * 60_000));
    act(() => timer().pause());
    act(() => vi.advanceTimersByTime(6 * 60 * 60_000));
    expect(openEditor).not.toHaveBeenCalled();
    act(() => timer().resume());
    act(() => vi.advanceTimersByTime(4 * 60 * 60_000));
    expect(openEditor).toHaveBeenCalledTimes(1);
    expect(openEditor.mock.calls[0][0].segments).toEqual([
      { start: T0, end: T0 + 4 * 60 * 60_000 },
      { start: T0 + 10 * 60 * 60_000, end: T0 + 14 * 60 * 60_000 },
    ]);
  });

  it("auto-stops a timer left paused for the limit", () => {
    const { timer, openEditor } = setup();
    act(() => timer().start());
    act(() => vi.advanceTimersByTime(60 * 60_000));
    act(() => timer().pause());
    act(() => vi.advanceTimersByTime(AUTO_STOP_MS + 30_000));
    expect(timer().running).toBeNull();
    expect(openEditor).toHaveBeenCalledTimes(1);
    expect(openEditor.mock.calls[0][0]).toMatchObject({
      autoStopped: "paused",
      entry: { start: T0, end: T0 + 60 * 60_000 },
    });
  });

  it("auto-stops immediately, without scheduling checks, if already past the limit", () => {
    const { hook, openEditor } = setup();
    act(() => hook.result.current.start());
    vi.setSystemTime(T0 + AUTO_STOP_MS + 5_000); // e.g. the laptop slept
    act(() => vi.advanceTimersByTime(30_000));
    expect(openEditor).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("stops checking once stopped", () => {
    const { timer } = setup();
    act(() => timer().start());
    act(() => timer().stop(T0 + 1000));
    expect(vi.getTimerCount()).toBe(0);
  });

  it("restore resumes a timer left running recently", () => {
    localStorage.setItem(
      "tasktick-running",
      JSON.stringify({ startedAt: T0 - 60_000, segments: [], resumedAt: T0 - 60_000 })
    );
    const { timer, openEditor } = setup();
    act(() => timer().restore());
    expect(timer().running).toEqual({
      startedAt: T0 - 60_000,
      segments: [],
      resumedAt: T0 - 60_000,
    });
    expect(openEditor).not.toHaveBeenCalled();
  });

  it("restore reads the old timer shape as one active stretch", () => {
    localStorage.setItem("tasktick-running", JSON.stringify({ startedAt: T0 - 60_000 }));
    const { timer } = setup();
    act(() => timer().restore());
    expect(timer().running).toEqual({
      startedAt: T0 - 60_000,
      segments: [],
      resumedAt: T0 - 60_000,
    });
  });

  it("restore keeps a paused timer paused", () => {
    localStorage.setItem(
      "tasktick-running",
      JSON.stringify({ startedAt: T0 - 60_000, segments: [{ start: T0 - 60_000, end: T0 - 30_000 }], resumedAt: null })
    );
    const { timer } = setup();
    act(() => timer().restore());
    expect(timer().running).toEqual({
      startedAt: T0 - 60_000,
      segments: [{ start: T0 - 60_000, end: T0 - 30_000 }],
      resumedAt: null,
    });
  });

  it("restore turns a timer left past the limit into an auto-stopped draft", () => {
    const startedAt = T0 - AUTO_STOP_MS - 3600e3;
    localStorage.setItem("tasktick-running", JSON.stringify({ startedAt }));
    const { timer, openEditor } = setup();
    act(() => timer().restore());
    expect(timer().running).toBeNull();
    expect(stored()).toBeNull();
    expect(openEditor.mock.calls[0][0]).toMatchObject({
      autoStopped: "limit",
      entry: { start: startedAt, end: startedAt + AUTO_STOP_MS },
    });
  });

  it("restore with nothing stored stays idle", () => {
    const { timer, openEditor } = setup();
    act(() => timer().restore());
    expect(timer().running).toBeNull();
    expect(openEditor).not.toHaveBeenCalled();
  });
});

describe("useTimer notes", () => {
  it("are persisted, survive pausing, and reach the draft", () => {
    const { timer, openEditor } = setup();
    act(() => timer().start());
    act(() => timer().setNotes({ notes: [{ at: T0, text: "a" }] }));
    expect(JSON.parse(stored()!).notes).toEqual([{ at: T0, text: "a" }]);
    act(() => vi.advanceTimersByTime(60_000));
    act(() => timer().pause());
    act(() => timer().stop(T0 + 120_000));
    expect(openEditor.mock.calls[0][0].entry.note).toBe("16:00 a");

    act(() => timer().start());
    expect(timer().running?.notes).toBeUndefined();
  });

  it("are ignored when idle", () => {
    const { timer } = setup();
    act(() => timer().setNotes({ notes: [{ at: T0, text: "a" }] }));
    expect(timer().running).toBeNull();
  });
});
