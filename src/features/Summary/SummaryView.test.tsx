// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { DEFAULT_SETTINGS } from "../../types";
import { dayKeyOf } from "../../lib/time";
import { makeEntry } from "../../test/fixtures";
import { SummaryView } from "./SummaryView";

// jsdom has no canvas.
vi.mock("./PieChart", () => ({ PieChart: () => null }));
vi.mock("./DailyBarChart", () => ({ DailyBarChart: () => null }));

afterEach(cleanup);

describe("expanded rows", () => {
  it.each([true, false])("show a blank work name as a dash (merge by category: %s)", (mergeByCategory) => {
    const entry = makeEntry({ title: "", category: "Consulting" });
    const { container } = render(
      <SummaryView
        entries={[entry]}
        settings={{ ...DEFAULT_SETTINGS, mergeByCategory }}
        initialDay={dayKeyOf(entry.start)}
        onSettingsChange={() => {}}
      />
    );
    fireEvent.click(container.querySelector(".summary-row")!);
    expect(container.querySelector(".group-entry-title")?.textContent).toBe("-");
    const subtitles = [...container.querySelectorAll(".group-subtitle")].map((el) => el.textContent);
    expect(subtitles).toEqual(mergeByCategory ? ["-"] : []);
  });
});
