import { describe, expect, it } from "vitest";
import { autoStopDraft, newEntryDraft, pastEntryDraft } from "./drafts";
import { AUTO_STOP_MS } from "../lib/time";

const HOUR = 60 * 60 * 1000;

describe("newEntryDraft", () => {
  it("is a blank pending entry without an id", () => {
    expect(newEntryDraft(100, 200)).toEqual({
      mode: "new",
      entry: { id: "", title: "", tags: [], start: 100, end: 200, updatedAt: 0, pending: true },
    });
  });

  it("marks auto-stopped drafts", () => {
    expect(newEntryDraft(100, 200, true).autoStopped).toBe(true);
  });
});

describe("pastEntryDraft", () => {
  it("covers the hour before now", () => {
    const { entry } = pastEntryDraft(10 * HOUR);
    expect([entry.start, entry.end]).toEqual([9 * HOUR, 10 * HOUR]);
  });
});

describe("autoStopDraft", () => {
  const running = { startedAt: 1_000_000, elapsedMs: 0, resumedAt: 1_000_000 };

  it("is null with no timer or before the limit", () => {
    expect(autoStopDraft(null, Date.now())).toBeNull();
    expect(autoStopDraft(running, running.startedAt + AUTO_STOP_MS - 1)).toBeNull();
  });

  it("caps the entry at exactly the limit once reached", () => {
    for (const now of [running.startedAt + AUTO_STOP_MS, running.startedAt + 3 * AUTO_STOP_MS]) {
      const draft = autoStopDraft(running, now);
      expect(draft?.autoStopped).toBe(true);
      expect(draft?.entry).toMatchObject({
        start: running.startedAt,
        end: running.startedAt + AUTO_STOP_MS,
      });
    }
  });

  it("counts only active time when the timer was paused", () => {
    const paused = {
      startedAt: 1_000_000,
      elapsedMs: AUTO_STOP_MS / 2,
      resumedAt: null,
    };
    expect(autoStopDraft(paused, paused.startedAt + 20 * HOUR)).toBeNull();
    expect(
      autoStopDraft({ ...paused, elapsedMs: AUTO_STOP_MS }, paused.startedAt + 20 * HOUR)
    ).toMatchObject({
      entry: { start: paused.startedAt, end: paused.startedAt + AUTO_STOP_MS },
    });
  });
});
