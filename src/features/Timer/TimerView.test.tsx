// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { TimerView } from "./TimerView";

const T0 = 1_800_000_000_000;
const HOUR = 3600e3;
const bigButton = () => document.querySelector(".timer-big") as HTMLButtonElement;
const hint = () => [...document.querySelectorAll(".hint")].map((el) => el.textContent);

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
    render(<TimerView running={null} onStart={onStart} onStop={vi.fn()} />);
    expect(bigButton().textContent).toBe("0:00:00Start");
    expect(hint()).toEqual([]);
    fireEvent.click(bigButton());
    expect(onStart).toHaveBeenCalled();
  });

  it("running: ticks every second and stops at the tap time", () => {
    const onStop = vi.fn();
    render(<TimerView running={{ startedAt: T0 - 65_000 }} onStart={vi.fn()} onStop={onStop} />);
    expect(bigButton().textContent).toBe("0:01:05Stop");

    act(() => vi.advanceTimersByTime(1000));
    expect(bigButton().textContent).toBe("0:01:06Stop");
    expect(hint()).toEqual(["Auto-stops after 8 hours."]);

    fireEvent.click(bigButton());
    expect(onStop).toHaveBeenCalledWith(T0 + 1000);
  });

  it("warns once the timer has run past half the auto-stop limit", () => {
    render(<TimerView running={{ startedAt: T0 - 4 * HOUR }} onStart={vi.fn()} onStop={vi.fn()} />);
    expect(hint()).toEqual(["Auto-stops after 8 hours."]);
    act(() => vi.advanceTimersByTime(1000));
    expect(hint()).toEqual(["Still tracking? It auto-stops at 8 hours."]);
  });

  it("read-only: disabled with an explanation", () => {
    const onStart = vi.fn();
    render(<TimerView running={null} readOnly onStart={onStart} onStop={vi.fn()} />);
    expect(bigButton().disabled).toBe(true);
    expect(bigButton().textContent).toBe("0:00:00View only");
    expect(hint()).toEqual(["Read-only on this device; edits are disabled."]);
    fireEvent.click(bigButton());
    expect(onStart).not.toHaveBeenCalled();
  });

  it("stops ticking when the timer stops", () => {
    const { rerender } = render(
      <TimerView running={{ startedAt: T0 }} onStart={vi.fn()} onStop={vi.fn()} />
    );
    rerender(<TimerView running={null} onStart={vi.fn()} onStop={vi.fn()} />);
    expect(vi.getTimerCount()).toBe(0);
    expect(screen.getByRole("button").textContent).toBe("0:00:00Start");
  });
});
