import { describe, expect, it } from "vitest";
import { autoStopDraft, capSegments, newEntryDraft, pastEntryDraft, stopDraft } from "./drafts";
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
    expect(newEntryDraft(100, 200, "limit").autoStopped).toBe("limit");
  });
});

describe("pastEntryDraft", () => {
  it("covers the hour before now", () => {
    const { entry } = pastEntryDraft(10 * HOUR);
    expect([entry.start, entry.end]).toEqual([9 * HOUR, 10 * HOUR]);
  });
});

describe("capSegments", () => {
  it("keeps whole stretches under the limit and cuts the one that crosses it", () => {
    const segments = [
      { start: 0, end: 2 * HOUR },
      { start: 3 * HOUR, end: 6 * HOUR },
      { start: 7 * HOUR, end: 9 * HOUR },
    ];
    expect(capSegments(segments, 4 * HOUR)).toEqual([
      { start: 0, end: 2 * HOUR },
      { start: 3 * HOUR, end: 5 * HOUR },
    ]);
    expect(capSegments(segments, 5 * HOUR)).toEqual(segments.slice(0, 2));
  });
});

describe("stopDraft", () => {
  const T = 1_000_000;

  it("is a plain range for a timer that was never paused", () => {
    const draft = stopDraft({ startedAt: T, segments: [], resumedAt: T }, T + HOUR);
    expect(draft.segments).toBeUndefined();
    expect(draft.entry).toMatchObject({ start: T, end: T + HOUR });
  });

  it("keeps real times, one stretch per entry, when paused and resumed", () => {
    const draft = stopDraft(
      { startedAt: T, segments: [{ start: T, end: T + HOUR }], resumedAt: T + 5 * HOUR },
      T + 6 * HOUR
    );
    expect(draft.segments).toEqual([
      { start: T, end: T + HOUR },
      { start: T + 5 * HOUR, end: T + 6 * HOUR },
    ]);
    expect(draft.entry).toMatchObject({ start: T, end: T + 6 * HOUR });
  });

  it("ends at the pause when stopped while paused", () => {
    const draft = stopDraft({ startedAt: T, segments: [{ start: T, end: T + HOUR }], resumedAt: null }, T + 9 * HOUR);
    expect(draft.segments).toBeUndefined();
    expect(draft.entry).toMatchObject({ start: T, end: T + HOUR });
  });
});

describe("autoStopDraft", () => {
  const running = { startedAt: 1_000_000, segments: [], resumedAt: 1_000_000 };

  it("is null with no timer or before the limit", () => {
    expect(autoStopDraft(null, Date.now())).toBeNull();
    expect(autoStopDraft(running, running.startedAt + AUTO_STOP_MS - 1)).toBeNull();
  });

  it("caps the entry at exactly the limit once reached", () => {
    for (const now of [running.startedAt + AUTO_STOP_MS, running.startedAt + 3 * AUTO_STOP_MS]) {
      const draft = autoStopDraft(running, now);
      expect(draft?.autoStopped).toBe("limit");
      expect(draft?.entry).toMatchObject({
        start: running.startedAt,
        end: running.startedAt + AUTO_STOP_MS,
      });
    }
  });

  it("counts only active time and caps across stretches", () => {
    const T = running.startedAt;
    const resumed = { startedAt: T, segments: [{ start: T, end: T + 6 * HOUR }], resumedAt: T + 10 * HOUR };
    expect(autoStopDraft(resumed, T + 11 * HOUR)).toBeNull();
    expect(autoStopDraft(resumed, T + 13 * HOUR)?.segments).toEqual([
      { start: T, end: T + 6 * HOUR },
      { start: T + 10 * HOUR, end: T + 12 * HOUR },
    ]);
  });

  it("stops a timer left paused for the limit, keeping the time before the pause", () => {
    const T = running.startedAt;
    const paused = { startedAt: T, segments: [{ start: T, end: T + HOUR }], resumedAt: null };
    expect(autoStopDraft(paused, T + HOUR + AUTO_STOP_MS - 1)).toBeNull();
    expect(autoStopDraft(paused, T + HOUR + AUTO_STOP_MS)).toMatchObject({
      autoStopped: "paused",
      entry: { start: T, end: T + HOUR },
    });
  });
});

describe("fromTimer", () => {
  const T = 1_000_000;

  it("marks every draft made by stopping the timer", () => {
    const drafts = [
      stopDraft({ startedAt: T, segments: [], resumedAt: T }, T + HOUR),
      stopDraft({ startedAt: T, segments: [{ start: T, end: T + HOUR }], resumedAt: T + 2 * HOUR }, T + 3 * HOUR),
      stopDraft({ startedAt: T, segments: [], resumedAt: null }, T + HOUR),
      autoStopDraft({ startedAt: T, segments: [], resumedAt: T }, T + AUTO_STOP_MS),
      autoStopDraft({ startedAt: T, segments: [{ start: T, end: T + HOUR }], resumedAt: null }, T + HOUR + AUTO_STOP_MS),
    ];
    for (const draft of drafts) expect(draft?.fromTimer).toBe(true);
  });

  it("leaves Add past entry unmarked", () => {
    expect(pastEntryDraft(10 * HOUR).fromTimer).toBeUndefined();
  });
});
