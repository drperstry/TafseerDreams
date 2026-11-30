import { describe, expect, it } from "vitest";
import { normalizePhone } from "../mobile/src/lib/phone";

describe("normalizePhone", () => {
  it("accepts Saudi local formats", () => {
    expect(normalizePhone("0501234567")).toBe("+966501234567");
    expect(normalizePhone("50 123 4567")).toBe("+966501234567");
    expect(normalizePhone("٠٥٠١٢٣٤٥٦٧")).toBe("+966501234567");
    expect(normalizePhone("+966 0501234567")).toBe("+966501234567");
    expect(normalizePhone("00966-50-123-4567")).toBe("+966501234567");
    expect(normalizePhone("966501234567")).toBe("+966501234567");
  });
  it("accepts international numbers with a country code", () => {
    expect(normalizePhone("+44 7700 900123")).toBe("+447700900123");
    expect(normalizePhone("0020 100 123 4567")).toBe("+201001234567");
    expect(normalizePhone("+1 (415) 555-2671")).toBe("+14155552671");
  });
  it("rejects invalid numbers", () => {
    expect(normalizePhone("")).toBeNull();
    expect(normalizePhone("12345")).toBeNull();
    expect(normalizePhone("07700900123")).toBeNull(); // foreign local format without a code
    expect(normalizePhone("+966 11 123 4567")).toBeNull(); // Saudi landline
  });
});
