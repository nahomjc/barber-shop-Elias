import { describe, expect, it } from "vitest";
import { isExclusionViolation } from "./errors";

describe("isExclusionViolation", () => {
  it("recognises a Postgres exclusion violation and a wrapped cause", () => {
    expect(isExclusionViolation({ code: "23P01" })).toBe(true);
    expect(isExclusionViolation({ cause: { code: "23P01" } })).toBe(true);
    expect(isExclusionViolation({ code: "23505" })).toBe(false);
  });
});
