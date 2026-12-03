// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { TimerView } from "./TimerView";

const T0 = 1_800_000_000_000;
const HOUR = 3600e3;
const bigButton = () => document.querySelector(".timer-big") as HTMLButtonElement;
const pauseButton = () => document.querySelector(".timer-pause") as HTMLButtonElement | null;
const hint = () => [...document.querySelectorAll(".hint")].map((el) => el.textContent);

const active = () => ({ startedAt: T0, segments: [], resumedAt: T0 });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("TimerView", () => {
  it("idle: shows zero and starts on tap", () => {
    const onStart = vi.fn();
    render(<TimerView running={null} onStart={onStart} onStop={vi.fn()} onPause={vi.fn()} onResume={vi.fn()} />);
    expect(bigButton().textContent).toBe("0:00:00Start");
    expect(hint()).toEqual([]);
    expect(pauseButton()).toBeNull();
    fireEvent.click(bigButton());
    expect(onStart).toHaveBeenCalled();
  });

  it("running: ticks every second and stops at the tap time", () => {
    const onStop = vi.fn();
    render(
      <TimerView
        running={{ startedAt: T0 - 65_000, segments: [], resumedAt: T0 - 65_000 }}
        onStart={vi.fn()}
        onStop={onStop}
        onPause={vi.fn()}
        onResume={vi.fn()}
      />
    );
    expect(bigButton().textContent).toBe("0:01:05Stop");

    act(() => vi.advanceTimersByTime(1000));
    expect(bigButton().textContent).toBe("0:01:06Stop");
    expect(hint()).toEqual(["Auto-stops after 8 hours."]);

    fireEvent.click(bigButton());
    expect(onStop).toHaveBeenCalledWith(T0 + 1000);
  });

  it("pauses and resumes from the secondary button", () => {
    const onPause = vi.fn();
    const onResume = vi.fn();
    render(
      <TimerView
        running={active()}
        onStart={vi.fn()}
        onStop={vi.fn()}
        onPause={onPause}
        onResume={onResume}
      />
    );
    expect(pauseButton()?.textContent).toBe("Pause");
    fireEvent.click(pauseButton()!);
    expect(onPause).toHaveBeenCalled();

    render(
      <TimerView
        running={{ startedAt: T0 - 90_000, segments: [{ start: T0 - 90_000, end: T0 }], resumedAt: null }}
        onStart={vi.fn()}
        onStop={vi.fn()}
        onPause={onPause}
        onResume={onResume}
      />
    );
    const paused = [...document.querySelectorAll(".timer-pause")].at(-1) as HTMLButtonElement;
    expect(paused.textContent).toBe("Resume");
    expect([...document.querySelectorAll(".timer-card")].at(-1)?.querySelector(".timer-big")?.textContent).toBe("0:01:30Stop");
    fireEvent.click(paused);
    expect(onResume).toHaveBeenCalled();
  });

  it("freezes the clock while paused and does not schedule ticks", () => {
    render(
      <TimerView
        running={{ startedAt: T0 - 90_000, segments: [{ start: T0 - 90_000, end: T0 }], resumedAt: null }}
        onStart={vi.fn()}
        onStop={vi.fn()}
        onPause={vi.fn()}
        onResume={vi.fn()}
      />
    );
    expect(vi.getTimerCount()).toBe(0);
    act(() => vi.advanceTimersByTime(10_000));
    expect(bigButton().textContent).toBe("0:01:30Stop");
    expect(hint()).toEqual(["Paused. Elapsed time is frozen until you resume; auto-stops after 8 hours paused."]);
  });

  it("warns once the timer has run past half the auto-stop limit", () => {
    render(
      <TimerView
        running={{ startedAt: T0 - 4 * HOUR, segments: [], resumedAt: T0 - 4 * HOUR }}
        onStart={vi.fn()}
        onStop={vi.fn()}
        onPause={vi.fn()}
        onResume={vi.fn()}
      />
    );
    expect(hint()).toEqual(["Auto-stops after 8 hours."]);
    act(() => vi.advanceTimersByTime(1000));
    expect(hint()).toEqual(["Still tracking? It auto-stops at 8 hours."]);
  });

  it("read-only: disabled with an explanation", () => {
    const onStart = vi.fn();
    const onPause = vi.fn();
    render(
      <TimerView
        running={{ startedAt: T0 - 90_000, segments: [], resumedAt: T0 - 90_000 }}
        readOnly
        onStart={onStart}
        onStop={vi.fn()}
        onPause={onPause}
        onResume={vi.fn()}
      />
    );
    expect(bigButton().disabled).toBe(true);
    expect(bigButton().textContent).toBe("0:01:30View only");
    expect(pauseButton()?.disabled).toBe(true);
    expect(hint()).toEqual(["Auto-stops after 8 hours.", "Read-only on this device; edits are disabled."]);
    fireEvent.click(bigButton());
    fireEvent.click(pauseButton()!);
    expect(onStart).not.toHaveBeenCalled();
    expect(onPause).not.toHaveBeenCalled();
  });

  it("stops ticking when the timer stops", () => {
    const { rerender } = render(
      <TimerView
        running={active()}
        onStart={vi.fn()}
        onStop={vi.fn()}
        onPause={vi.fn()}
        onResume={vi.fn()}
      />
    );
    rerender(
      <TimerView running={null} onStart={vi.fn()} onStop={vi.fn()} onPause={vi.fn()} onResume={vi.fn()} />
    );
    expect(vi.getTimerCount()).toBe(0);
    expect(screen.getByRole("button").textContent).toBe("0:00:00Start");
  });
});
