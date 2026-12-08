import { describe, expect, it } from "vitest";
import { notesBySegment, notesText, takenNotes } from "./timerNotes";
import { fromGmt8 } from "./time";

const at = (h: number, m = 0) => fromGmt8(2026, 12, 9, h, m);

describe("takenNotes", () => {
  it("is empty for a timer without notes", () => {
    expect(takenNotes({ startedAt: 1, segments: [], resumedAt: 1 })).toEqual([]);
  });

  it("includes text typed but not added yet, and drops blank notes", () => {
    expect(
      takenNotes({
        startedAt: 1,
        segments: [],
        resumedAt: 1,
        notes: [{ at: 2, text: " a " }, { at: 3, text: "  " }],
        noteDraft: { at: 4, text: "half" },
      })
    ).toEqual([{ at: 2, text: "a" }, { at: 4, text: "half" }]);
  });
});

describe("notesText", () => {
  it("is one line per note, led by its GMT+8 time", () => {
    expect(notesText([{ at: at(9, 5), text: "a" }, { at: at(14, 32), text: "b" }])).toBe("09:05 a\n14:32 b");
  });
});

describe("notesBySegment", () => {
  const segments = [
    { start: at(14), end: at(15) },
    { start: at(16), end: at(17) },
  ];

  it("puts each note on the stretch it was written in", () => {
    expect(notesBySegment([{ at: at(14, 32), text: "a" }, { at: at(16), text: "b" }], segments)).toEqual([
      "14:32 a",
      "16:00 b",
    ]);
  });

  it("puts a note written while paused on the stretch before the pause", () => {
    expect(notesBySegment([{ at: at(15, 30), text: "a" }], segments)).toEqual(["15:30 a", ""]);
  });

  it("keeps notes from outside every stretch", () => {
    expect(notesBySegment([{ at: at(13), text: "a" }, { at: at(18), text: "b" }], segments)).toEqual([
      "13:00 a",
      "18:00 b",
    ]);
  });
});
