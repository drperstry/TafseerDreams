import { afterEach, describe, expect, it } from "vitest";
import { weeklyTimes } from "../mobile/src/lib/weekly-times";

const tz = process.env.TZ;
afterEach(() => { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; });

describe("weeklyTimes", () => {
  it("gives only the chosen time for one week", () => {
    const first = new Date(2026, 11, 29, 21, 30);
    expect(weeklyTimes(first, 1)).toEqual([first]);
  });
  it("repeats the weekday and time across a new year, and leaves the first date unchanged", () => {
    const first = new Date(2026, 11, 29, 21, 30);
    expect(weeklyTimes(first, 4)).toEqual([
      new Date(2026, 11, 29, 21, 30), new Date(2027, 0, 5, 21, 30), new Date(2027, 0, 12, 21, 30), new Date(2027, 0, 19, 21, 30),
    ]);
    expect(first).toEqual(new Date(2026, 11, 29, 21, 30));
  });
  it("keeps the clock time when daylight saving changes", () => {
    process.env.TZ = "Europe/London"; // clocks change on 2027-03-28
    expect(weeklyTimes(new Date("2027-03-24T21:30:00Z"), 2).map((d) => d.toISOString()))
      .toEqual(["2027-03-24T21:30:00.000Z", "2027-03-31T20:30:00.000Z"]);
  });
});
