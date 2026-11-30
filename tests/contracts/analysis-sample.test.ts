import { expect, it } from "vitest";
import { parseAnalysisSample, resolveAnalysisSampleScope } from "@kbo/contracts";

it("parses date bounds, season lists and Boolean precedence as structured conditions", () => {
  expect(
    parseAnalysisSample("season IN (2024, 2022, 2022) OR season=2025 AND date>=2025-07-15"),
  ).toEqual({
    kind: "or",
    terms: [
      { kind: "season", years: [2022, 2024] },
      {
        kind: "and",
        terms: [
          { kind: "season", years: [2025] },
          { kind: "date", operator: ">=", date: "2025-07-15" },
        ],
      },
    ],
  });
  expect(parseAnalysisSample("(season=2022 OR season=2024) AND date<2024-04-03").kind).toBe("and");
});

it("rejects invalid calendars, trailing tokens and separate dates alongside a condition", () => {
  expect(() => parseAnalysisSample("season = 2024\nAND date >= 2024-02-30")).toThrow("2행 13열");
  expect(() => parseAnalysisSample("season=2024; SELECT 1")).toThrow("1행 12열");
  expect(() =>
    resolveAnalysisSampleScope({ season: 2024, sample: "season=2024", dateFrom: "2024-04-01" }),
  ).toThrow("조건식");
  expect(
    resolveAnalysisSampleScope({
      season: 2024,
      sample: "career",
      dateFrom: "2023-06-01",
      dateTo: "2024-06-01",
    }),
  ).toMatchObject({
    sample: "career",
    competition: "regular",
    dateFrom: "2023-06-01",
    dateTo: "2024-06-01",
  });
  expect(() =>
    resolveAnalysisSampleScope({
      season: 2024,
      sample: "career",
      dateFrom: "2024-06-02",
      dateTo: "2024-06-01",
    }),
  ).toThrow("종료일");
});
