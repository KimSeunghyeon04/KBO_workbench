import type { BattingStatisticsTotals } from "@kbo/contracts";

type BattingValueInputs = Pick<
  BattingStatisticsTotals,
  | "atBats"
  | "hits"
  | "doubles"
  | "triples"
  | "homeRuns"
  | "walks"
  | "intentionalWalks"
  | "hitByPitch"
  | "sacrificeFlies"
>;

type RunWeights = readonly [
  walk: number,
  hitByPitch: number,
  single: number,
  double: number,
  triple: number,
  homeRun: number,
];
export interface BattingValueReference {
  readonly weights: RunWeights;
  readonly leagueRate: number;
}

// KBO regular-season RE24 estimates in runs above an out. See docs/analysis/features/02-statistics.md.
const seasonWeights: ReadonlyMap<number, RunWeights> = new Map([
  [
    2020,
    [0.709867860589, 0.712838600619, 0.849203548894, 1.211566021819, 1.476145855595, 1.77561501346],
  ],
  [
    2021,
    [
      0.684113224995, 0.702127050631, 0.821075066597, 1.160208809043, 1.417120656125,
      1.779522272487,
    ],
  ],
  [
    2022,
    [
      0.662235240107, 0.689471912814, 0.784589554709, 1.110478620995, 1.518707939163,
      1.740066017307,
    ],
  ],
  [
    2023,
    [
      0.664984929817, 0.692888563016, 0.809383389616, 1.159716227558, 1.503031169445,
      1.711286824211,
    ],
  ],
  [
    2024,
    [
      0.730056521014, 0.743817693219, 0.860376874677, 1.191462761071, 1.402525550385,
      1.773694792854,
    ],
  ],
  [
    2025,
    [
      0.686442149094, 0.700309343751, 0.818234311652, 1.098258584567, 1.460719443359,
      1.730737304819,
    ],
  ],
  [
    2026,
    [0.701672073623, 0.723655165843, 0.841452249856, 1.18923737885, 1.484560595164, 1.745900298157],
  ],
]);

export function regularSeasonBattingWeights(season: number) {
  return seasonWeights.get(season);
}

export function battingValuePerOpportunity(row: BattingValueInputs, weights: RunWeights) {
  const unintentionalWalks = row.walks - row.intentionalWalks;
  const opportunities = row.atBats + unintentionalWalks + row.hitByPitch + row.sacrificeFlies;
  if (opportunities === 0) return null;
  const singles = row.hits - row.doubles - row.triples - row.homeRuns;
  const [walk, hitByPitch, single, double, triple, homeRun] = weights;
  return (
    (walk * unintentionalWalks +
      hitByPitch * row.hitByPitch +
      single * singles +
      double * row.doubles +
      triple * row.triples +
      homeRun * row.homeRuns) /
    opportunities
  );
}

export function relativeBattingValue(
  row: BattingValueInputs,
  reference: BattingValueReference | undefined,
): number | null {
  if (reference === undefined) return null;
  const rate = battingValuePerOpportunity(row, reference.weights);
  return rate === null ? null : (rate / reference.leagueRate - 1) * 100;
}

export function relativePitchingValue(
  allowed: BattingValueInputs | undefined,
  reference: BattingValueReference | undefined,
): number | null {
  const value = allowed === undefined ? null : relativeBattingValue(allowed, reference);
  return value === null ? null : 0 - value;
}
