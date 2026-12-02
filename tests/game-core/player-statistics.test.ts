import { expect, it } from "vitest";
import {
  battingStatistics,
  battingValuePerOpportunity,
  careerRelativeValue,
  leagueBattingValueReference,
  pitchingFip,
  pitchingStatistics,
  regularSeasonFipReference,
  relativeBattingValue,
  relativePitchingValue,
  summarizePlayerSplits,
} from "@kbo/game-core";
import { battingTotals, pitchingTotals } from "../helpers/player-statistics.js";

it("puts FIP on the season ERA scale without losing fractional innings", () => {
  const league = {
    outsRecorded: 27,
    homeRuns: 2,
    walks: 0,
    hitByPitch: 0,
    strikeouts: 9,
    earnedRuns: 4,
  };
  const reference = regularSeasonFipReference(2026, league);
  expect(reference?.constant).toBeCloseTo(3.807592666667, 10);
  expect(pitchingFip({ ...league, battersFaced: 32 }, 2, reference)).toBeCloseTo(4, 10);

  const row = { battersFaced: 6, outsRecorded: 4, walks: 1, hitByPitch: 1, strikeouts: 1 };
  expect(pitchingFip(row, 1, reference)).toBeCloseTo(16.894668166667, 10);
  expect(pitchingFip({ ...row, outsRecorded: 0 }, 1, reference)).toBeNull();
  expect(pitchingFip(row, undefined, reference)).toBeNull();
  expect(
    pitchingFip(
      { battersFaced: 0, outsRecorded: 1, walks: 0, hitByPitch: 0, strikeouts: 0 },
      undefined,
      reference,
    ),
  ).toBeCloseTo(3.807592666667, 10);
  expect(regularSeasonFipReference(2019, league)).toBeUndefined();
  expect(regularSeasonFipReference(2026, { ...league, earnedRuns: null })).toBeUndefined();
});

it("centers the RE-weighted batting rate on zero and distinguishes empty samples from outs", () => {
  const weights = [1, 2, 3, 4, 5, 6] as const;
  const row = {
    ...battingTotals,
    atBats: 10,
    hits: 4,
    doubles: 1,
    triples: 1,
    homeRuns: 1,
    walks: 3,
    intentionalWalks: 2,
    hitByPitch: 1,
    sacrificeFlies: 1,
    sacrificeBunts: 2,
  };
  expect(battingValuePerOpportunity(row, weights)).toBe(21 / 13);
  const reference = { weights, leagueRate: 1, standardDeviation: 0.5 };
  expect(relativeBattingValue(row, { ...reference, leagueRate: 21 / 13 })).toBe(0);
  expect(relativeBattingValue(row, reference)).toBeCloseTo(16 / 13);
  expect(relativeBattingValue(row, undefined)).toBeNull();
  expect(relativePitchingValue(row, { ...reference, leagueRate: 21 / 13 })).toBe(0);
  expect(relativePitchingValue(row, reference)).toBeCloseTo(-16 / 13);

  const noReach = {
    ...row,
    hits: 0,
    doubles: 0,
    triples: 0,
    homeRuns: 0,
    walks: 2,
    hitByPitch: 0,
    sacrificeFlies: 0,
  };
  expect(relativeBattingValue(noReach, reference)).toBe(-2);
  expect(relativeBattingValue({ ...noReach, atBats: 0 }, reference)).toBeNull();
  expect(relativePitchingValue(noReach, reference)).toBe(2);
  expect(relativePitchingValue({ ...noReach, atBats: 0 }, reference)).toBeNull();
  expect(relativePitchingValue(undefined, reference)).toBeNull();
});

it("uses the entire league rate and the unweighted variation of qualified players", () => {
  const weights = [1, 1, 1, 1, 1, 1] as const;
  const line = (atBats: number, hits: number) => ({
    atBats,
    hits,
    doubles: 0,
    triples: 0,
    homeRuns: 0,
    walks: 1,
    intentionalWalks: 1,
    hitByPitch: 0,
    sacrificeFlies: 0,
  });
  const league = line(1600, 500);
  const a = line(400, 100);
  const b = line(800, 400);
  const below = line(399, 0);
  const reference = leagueBattingValueReference(league, [a, b, below, line(1, 0)], weights);
  expect(reference).toMatchObject({ leagueRate: 0.3125, standardDeviation: 0.125 });
  expect(relativeBattingValue(b, reference)).toBe(1.5);
  expect(relativePitchingValue(b, reference)).toBe(-1.5);
  expect(leagueBattingValueReference(league, [a, below], weights)).toBeUndefined();
  expect(leagueBattingValueReference(league, [a, a, a], weights)).toBeUndefined();
});

it("averages unrounded season scores by eligible opportunities", () => {
  expect(
    careerRelativeValue([
      [1.5, 600],
      [-0.5, 300],
      [null, 0],
    ]),
  ).toBeCloseTo(5 / 6);
  expect(
    careerRelativeValue([
      [1, 300],
      [null, 1],
    ]),
  ).toBeNull();
  expect(careerRelativeValue([[null, 0]])).toBeNull();
});

it("counts intentional walks and sacrifices in their proper split denominators", () => {
  const rows = summarizePlayerSplits(
    ["L", "R", "unknown"],
    [
      { bucket: "L", result: "double", countsAsAtBat: true },
      { bucket: "L", result: "intentional_walk", countsAsAtBat: false },
      { bucket: "L", result: "sacrifice_fly", countsAsAtBat: false },
      { bucket: "unknown", result: "strikeout", countsAsAtBat: true },
    ],
  );
  expect(rows).toMatchObject([
    {
      bucket: "L",
      plateAppearances: 3,
      atBats: 1,
      hits: 1,
      walks: 1,
      intentionalWalks: 1,
      totalBases: 2,
      obpDenominator: 3,
      avg: 1,
      obp: 2 / 3,
      slg: 2,
    },
    { bucket: "R", plateAppearances: 0, atBats: 0, avg: null, obp: null, ops: null },
    { bucket: "unknown", plateAppearances: 1, atBats: 1, strikeouts: 1, avg: 0, ops: 0 },
  ]);
});
it("calculates batting ratios from their distinct summed denominators", () => {
  expect(battingStatistics(battingTotals)).toMatchObject({
    totalBases: 6,
    avg: 0.4,
    obp: 0.5,
    slg: 1.2,
    ops: 1.7,
    kRate: 0.125,
    bbRate: 0.125,
  });
  expect(
    battingStatistics({
      ...battingTotals,
      atBats: 0,
      plateAppearances: 0,
      walks: 0,
      hitByPitch: 0,
      sacrificeFlies: 0,
    }),
  ).toMatchObject({ avg: null, obp: null, slg: null, ops: null, kRate: null, bbRate: null });
});
it("never turns missing ER into an all-game ERA or counts unknown innings in the known-game denominator", () => {
  expect(pitchingStatistics(pitchingTotals)).toMatchObject({
    era: null,
    knownGamesEra: 3,
    kRate: 0.2,
    bbRate: 0.05,
  });
  expect(
    pitchingStatistics({ ...pitchingTotals, knownErGames: 2, knownErOuts: 27, knownEarnedRuns: 3 })
      .era,
  ).toBe(3);
  expect(
    pitchingStatistics({
      ...pitchingTotals,
      knownErGames: 0,
      knownErOuts: 0,
      knownEarnedRuns: 0,
      battersFaced: 0,
    }),
  ).toMatchObject({
    era: null,
    knownGamesEra: null,
    kRate: null,
    bbRate: null,
    kMinusBbRate: null,
  });
});
