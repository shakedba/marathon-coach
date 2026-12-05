import { describe, expect, it } from "vitest";
import { NOTE_MAX, parseSkip, SKIP_REASONS } from "./skip";

describe("skip reasons", () => {
  it("offers body, weather and other reasons", () => {
    expect(SKIP_REASONS).toEqual(["time", "tired", "ill", "fever", "niggle", "rain", "heat", "wind", "weather", "other"]);
  });
  it("reads a reason from the form; a note only counts for 'other'", () => {
    expect(parseSkip("rain", "")).toEqual({ reason: "rain" });
    expect(parseSkip("time", "ignored")).toEqual({ reason: "time" });
    expect(parseSkip("snow", "")).toBeNull();
    expect(parseSkip(null, null)).toBeNull();
  });
  it("'other' needs text: trimmed, one line, capped", () => {
    expect(parseSkip("other", "   ")).toBeNull();
    expect(parseSkip("other", null)).toBeNull();
    expect(parseSkip("other", "  ילדה חולה\nבבית  ")).toEqual({ reason: "other", note: "ילדה חולה בבית" });
    expect(parseSkip("other", "x".repeat(500))!.note).toHaveLength(NOTE_MAX);
  });
});
