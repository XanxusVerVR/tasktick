// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { ShareActions } from "./ShareActions";
import { useFlash } from "./useFlash";

function stubNavigator(stubs: { clipboard?: unknown; share?: unknown }) {
  Object.defineProperty(navigator, "clipboard", { value: stubs.clipboard, configurable: true });
  Object.defineProperty(navigator, "share", { value: stubs.share, configurable: true });
}

/** Click and let the async handler's promise callbacks run. */
async function click(name: string) {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
}

const toast = () => document.querySelector(".toast")?.textContent ?? null;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  stubNavigator({});
});

describe("ShareActions", () => {
  it("copies the text and shows a toast that disappears", async () => {
    const writeText = vi.fn(async () => {});
    stubNavigator({ clipboard: { writeText } });
    render(<ShareActions title="Daily" text="the summary" />);

    await click("Copy");

    expect(writeText).toHaveBeenCalledWith("the summary");
    expect(toast()).toBe("Copied");
    act(() => vi.advanceTimersByTime(2199));
    expect(toast()).toBe("Copied");
    act(() => vi.advanceTimersByTime(1));
    expect(toast()).toBeNull();
  });

  it("reports a failed copy", async () => {
    stubNavigator({ clipboard: { writeText: vi.fn(async () => Promise.reject(new Error("denied"))) } });
    render(<ShareActions title="Daily" text="the summary" />);

    await click("Copy");

    expect(toast()).toBe("Copy failed");
  });

  it("uses the share sheet when available, without a toast", async () => {
    const share = vi.fn(async () => {});
    const writeText = vi.fn(async () => {});
    stubNavigator({ clipboard: { writeText }, share });
    render(<ShareActions title="Daily" text="the summary" />);

    await click("Share");

    expect(share).toHaveBeenCalledWith({ title: "Daily", text: "the summary" });
    expect(writeText).not.toHaveBeenCalled();
    expect(toast()).toBeNull();
  });

  it("treats a dismissed share sheet as nothing happening", async () => {
    stubNavigator({ share: vi.fn(async () => Promise.reject(new DOMException("cancel", "AbortError"))) });
    render(<ShareActions title="Daily" text="the summary" />);

    await click("Share");

    expect(toast()).toBeNull();
  });

  it("falls back to copying when there is no share sheet", async () => {
    const writeText = vi.fn(async () => {});
    stubNavigator({ clipboard: { writeText } });
    render(<ShareActions title="Daily" text="the summary" />);

    await click("Share");

    expect(writeText).toHaveBeenCalledWith("the summary");
    expect(toast()).toBe("Copied");
  });
});

describe("useFlash", () => {
  it("a new flash restarts the timer", () => {
    const { result } = renderHook(() => useFlash(1000));
    act(() => result.current.flash("first"));
    act(() => vi.advanceTimersByTime(800));
    act(() => result.current.flash("second"));
    act(() => vi.advanceTimersByTime(800));
    expect(result.current.message).toBe("second");
    act(() => vi.advanceTimersByTime(200));
    expect(result.current.message).toBe("");
  });

  it("cancels its timer on unmount", () => {
    const { result, unmount } = renderHook(() => useFlash(1000));
    act(() => result.current.flash("bye"));
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
