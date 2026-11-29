type FipWeights = readonly [homeRun: number, walkOrHitByPitch: number, strikeout: number];

interface FipInputs {
  outsRecorded: number;
  walks: number;
  hitByPitch: number;
  strikeouts: number;
}

export interface FipReference {
  weights: FipWeights;
  constant: number;
}

// Same-season RE24, measured against a non-home-run ball in play and scaled by nine.
const seasonWeights: ReadonlyMap<number, FipWeights> = new Map([
  [2020, [13.249202, 3.628918, -2.683998]],
  [2021, [13.445596, 3.579093, -2.567432]],
  [2022, [13.154935, 3.459015, -2.485072]],
  [2023, [12.788702, 3.366282, -2.589293]],
  [2024, [13.10948, 3.724173, -2.808688]],
  [2025, [12.972867, 3.565545, -2.580244]],
  [2026, [12.97977, 3.580825, -2.691986]],
]);

export function hasRegularSeasonFipWeights(season: number): boolean {
  return seasonWeights.has(season);
}

function rawFip(
  { outsRecorded, walks, hitByPitch, strikeouts }: FipInputs,
  homeRuns: number,
  [hrWeight, freePassWeight, strikeoutWeight]: FipWeights,
): number | null {
  if (outsRecorded === 0) return null;
  return (
    (3 *
      (hrWeight * homeRuns +
        freePassWeight * (walks + hitByPitch) +
        strikeoutWeight * strikeouts)) /
    outsRecorded
  );
}

export function regularSeasonFipReference(
  season: number,
  league: FipInputs & { homeRuns: number; earnedRuns: number | null },
): FipReference | undefined {
  const weights = seasonWeights.get(season);
  if (weights === undefined || league.earnedRuns === null) return undefined;
  const raw = rawFip(league, league.homeRuns, weights);
  if (raw === null) return undefined;
  return { weights, constant: (27 * league.earnedRuns) / league.outsRecorded - raw };
}

export function pitchingFip(
  row: FipInputs & { battersFaced: number },
  homeRuns: number | undefined,
  reference: FipReference | undefined,
): number | null {
  if (reference === undefined || (homeRuns === undefined && row.battersFaced > 0)) return null;
  const raw = rawFip(row, homeRuns ?? 0, reference.weights);
  return raw === null ? null : raw + reference.constant;
}
