import { describe, expect, it } from "vitest";
import {
  appendQuickNote,
  buildMonthGrid,
  countWords,
  escapeLikePattern,
  getDiaryStreak,
  hasContent,
} from "../index";

describe("appendQuickNote", () => {
  it("appends a local-time note without a leading or duplicate blank line", () => {
    const lateNight = new Date(2026, 11, 31, 23, 58);
    expect(appendQuickNote("", "  Catatan pertama  ", lateNight)).toBe(
      "[23:58] Catatan pertama"
    );
    expect(appendQuickNote("Sudah ada\n\n", " lanjut ", lateNight)).toBe(
      "Sudah ada\n[23:58] lanjut"
    );
  });

  it("leaves content unchanged when the quick note is blank", () => {
    expect(appendQuickNote("Isi lama", " \n ", new Date(2027, 0, 1))).toBe(
      "Isi lama"
    );
  });
});

describe("content helpers", () => {
  it("counts whitespace-separated words and rejects whitespace-only entries", () => {
    expect(countWords("  satu\n dua\t tiga ")).toBe(3);
    expect(countWords(" \n\t")).toBe(0);
    expect(hasContent(" \n\t")).toBe(false);
    expect(hasContent(" isi ")).toBe(true);
  });
});

describe("getDiaryStreak", () => {
  it("does not break a streak when today is still unwritten", () => {
    expect(
      getDiaryStreak(
        ["2026-12-30", "2026-12-31"],
        "2027-01-01"
      )
    ).toBe(2);
  });

  it("counts a current-day entry and stops at a missing calendar date", () => {
    expect(
      getDiaryStreak(
        ["2027-01-01", "2026-12-31", "2026-12-29"],
        "2027-01-01"
      )
    ).toBe(2);
  });

  it("returns zero when neither today nor yesterday has an entry", () => {
    expect(getDiaryStreak(["2026-12-30"], "2027-01-01")).toBe(0);
  });
});

describe("buildMonthGrid", () => {
  it("builds a Monday-first December 2026 grid across year boundaries", () => {
    const grid = buildMonthGrid(2026, 11);
    expect(grid).toHaveLength(6);
    expect(grid.every((week) => week.length === 7)).toBe(true);
    expect(grid[0]).toEqual([
      null,
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
    ]);
    expect(grid[4][3]).toBe("2026-12-31");
    expect(grid[4][4]).toBeNull();
  });

  it("handles February in a leap year and a January start", () => {
    const february = buildMonthGrid(2024, 1);
    expect(february[4][3]).toBe("2024-02-29");
    expect(february.flat().filter(Boolean)).toHaveLength(29);
    expect(buildMonthGrid(2027, 0)[0][4]).toBe("2027-01-01");
  });
});

describe("escapeLikePattern", () => {
  it("escapes SQL LIKE wildcards and escape characters", () => {
    expect(escapeLikePattern("100%_done\\")).toBe(
      "100\\%\\_done\\\\"
    );
  });
});
