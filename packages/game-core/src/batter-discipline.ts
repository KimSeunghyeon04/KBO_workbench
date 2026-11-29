import { inAnalysisPeriod, resolveAnalysisScope } from "@kbo/contracts";
import type {
  DisciplineRow,
  DisciplineSnapshot,
  DisciplinePoint,
  DisciplineQuery,
  DisciplineResponse,
  DisciplineGroup,
  DisciplinePeriodInput,
} from "@kbo/contracts";
import { crossingTime, pitchComparisonStart } from "./pitch-trajectory.js";
import {
  compareDisciplineCourses,
  conventionalCourseRates,
  unitDisciplineSample,
  type DisciplineTally,
  type WeightedDisciplineSample,
} from "./batter-course-comparison.js";
import { STRIKE_ZONE_HALF_WIDTH_FEET } from "./strike-zone.js";
import { observedPitchLocation } from "./pitch-location.js";

const FT_CM = 30.48;
const HALF_ZONE = STRIKE_ZONE_HALF_WIDTH_FEET;
const cuts = [-40, -20, 0, 20, 40];
export const DISCIPLINE_MIN_CONTROLS = 20;
type PreparedPoint = DisciplinePoint & { batterId: string };
export interface PreparedDisciplineSeason {
  snapshot: Omit<DisciplineSnapshot, "rows">;
  rows: readonly Pick<
    DisciplineRow,
    | "gameDate"
    | "batterId"
    | "eligible"
    | "balls"
    | "strikes"
    | "pitchType"
    | "stance"
    | "inZone"
    | "swing"
  >[];
  points: readonly PreparedPoint[];
}

const bin = (value: number, boundaries: readonly number[]): number => {
  const index = boundaries.findIndex((limit) => value < limit);
  return index < 0 ? boundaries.length : index;
};

export function disciplinePoint(
  row: DisciplineRow,
  reference: DisciplineSnapshot["reference"],
): DisciplinePoint | null {
  if (!row.eligible) return null;
  const location = observedPitchLocation(row);
  if (location === null) return null;
  const {
    xFeet: x,
    zFeet: z,
    normalizedX,
    normalizedZ,
    bottomFeet,
    topFeet,
    crossingSeconds,
  } = location;
  const y = row.crossPlateY;
  let expectedXCm: number | null = null;
  let expectedZCm: number | null = null;
  let expectedInZone: boolean | null = null;
  let deltaMs: number | null = null;
  const start = reference === null ? null : pitchComparisonStart(row);
  if (start !== null && reference !== null && y !== null) {
    const r = reference.trajectory;
    const distance = start.y - y;
    const expectedTime = crossingTime(distance, r.vy, r.ay);
    if (expectedTime !== null) {
      // Both clocks start at 50 ft. Restore this pitch's tangent there and use the season
      // reference curvature and crossing time for the counterfactual.
      const ex =
        start.x -
        (start.vx / start.vy) * distance +
        (r.lateralAcceleration * expectedTime ** 2) / 2;
      const ez =
        start.z -
        (start.vz / start.vy) * distance +
        (r.verticalAcceleration * expectedTime ** 2) / 2;
      const timeDifferenceMs = (crossingSeconds - start.seconds - expectedTime) * 1000;
      if (
        [ex * FT_CM, ez * FT_CM, (x - ex) * FT_CM, (z - ez) * FT_CM, timeDifferenceMs].every(
          Number.isFinite,
        )
      ) {
        expectedXCm = ex * FT_CM;
        expectedZCm = ez * FT_CM;
        expectedInZone = Math.abs(ex) <= HALF_ZONE && ez >= bottomFeet && ez <= topFeet;
        deltaMs = timeDifferenceMs;
      }
    }
  }
  return {
    gameId: row.gameId,
    revision: row.revision,
    pitchId: row.pitchId,
    gameDate: row.gameDate,
    pitchType: row.pitchType,
    stance: row.stance,
    speedKph: row.speedKph,
    balls: row.balls,
    strikes: row.strikes,
    swing: row.swing,
    whiff: row.whiff,
    xCm: x * FT_CM,
    zCm: z * FT_CM,
    normalizedX,
    normalizedZ,
    inZone: location.inZone,
    expectedXCm,
    expectedZCm,
    expectedInZone,
    deltaMs,
    deltaXCm: expectedXCm === null ? null : x * FT_CM - expectedXCm,
    deltaZCm: expectedZCm === null ? null : z * FT_CM - expectedZCm,
    cell: location.cell,
  };
}

export function prepareDisciplineSeason(snapshot: DisciplineSnapshot): PreparedDisciplineSeason {
  if (snapshot.rows === null) throw new Error("Discipline season requires source rows");
  return {
    snapshot: {
      season: snapshot.season,
      sourceHash: snapshot.sourceHash,
      reference: snapshot.reference,
    },
    rows: snapshot.rows.map(
      ({ gameDate, batterId, eligible, balls, strikes, pitchType, stance, inZone, swing }) => ({
        gameDate,
        batterId,
        eligible,
        balls,
        strikes,
        pitchType,
        stance,
        inZone,
        swing,
      }),
    ),
    points: snapshot.rows.flatMap((row) => {
      const point = disciplinePoint(row, snapshot.reference);
      return point === null ? [] : [{ ...point, batterId: row.batterId }];
    }),
  };
}

function matches(
  p: Pick<DisciplineRow, "balls" | "strikes" | "pitchType" | "stance">,
  q: DisciplineQuery,
) {
  return (
    (q.balls === undefined || p.balls === q.balls) &&
    (q.strikes === undefined || p.strikes === q.strikes) &&
    (q.pitchType === undefined || (p.pitchType ?? "구종 미상") === q.pitchType) &&
    (q.stance === undefined || p.stance === q.stance)
  );
}
const stratum = (p: DisciplinePoint): string =>
  JSON.stringify([
    p.balls,
    p.strikes,
    p.pitchType,
    p.stance,
    p.speedKph === null ? null : Math.floor(p.speedKph / 5),
    p.cell,
    p.inZone,
  ]);
const rate = (n: number, d: number): number | null => (d === 0 ? null : n / d);

type PreparedRow = PreparedDisciplineSeason["rows"][number];
type Conditions = Pick<PreparedRow, "balls" | "strikes" | "pitchType" | "stance">;
interface SampleBucket {
  rows: PreparedRow[];
  points: PreparedPoint[];
}
interface LeagueBucket {
  counts: readonly WeightedDisciplineSample<Conditions>[];
  controls?: {
    rows: readonly WeightedDisciplineSample<PreparedRow>[];
    points: readonly WeightedDisciplineSample<PreparedPoint>[];
  };
}
interface DisciplineIndex {
  batters: ReadonlyMap<string, SampleBucket>;
  days: ReadonlyMap<string, SampleBucket>;
  league: LeagueBucket;
  dailyLeague: Map<string, LeagueBucket>;
  recentControlDays: Set<LeagueBucket>;
}
const indexes = new WeakMap<PreparedDisciplineSeason, DisciplineIndex>();
const emptyBucket: SampleBucket = { rows: [], points: [] };

function sampleBucket(buckets: Map<string, SampleBucket>, key: string): SampleBucket {
  let bucket = buckets.get(key);
  if (bucket === undefined) {
    bucket = { rows: [], points: [] };
    buckets.set(key, bucket);
  }
  return bucket;
}

function aggregateSamples<T extends { swing: boolean }>(
  samples: readonly T[],
  key: (sample: T) => string,
): WeightedDisciplineSample<T>[] {
  const groups = new Map<string, WeightedDisciplineSample<T>>();
  for (const sample of samples) {
    const group = key(sample);
    const tally = groups.get(group);
    if (tally === undefined) groups.set(group, unitDisciplineSample(sample));
    else {
      tally.pitches++;
      tally.swings += Number(sample.swing);
    }
  }
  return [...groups.values()];
}

function conditions(p: Conditions) {
  return [p.balls, p.strikes, p.pitchType, p.stance];
}

function deltaGroup(value: number | null): string | null {
  return value === null ? null : String(bin(value, cuts));
}

function leagueBucket(points: readonly PreparedPoint[]): LeagueBucket {
  return { counts: aggregateSamples(points, (p) => JSON.stringify(conditions(p))) };
}

function leagueControls(
  bucket: LeagueBucket,
  samples: Pick<PreparedDisciplineSeason, "rows" | "points">,
) {
  // The same compact control bucket supplies every display group. Raw nullable
  // pitch types stay distinct in strata even though the public unknown filter selects both.
  bucket.controls ??= {
    rows: aggregateSamples(
      samples.rows.filter((p) => p.eligible && p.inZone !== null),
      (p) => JSON.stringify([...conditions(p), p.inZone]),
    ),
    points: aggregateSamples(samples.points, (p) =>
      JSON.stringify([
        stratum(p),
        p.expectedInZone,
        deltaGroup(p.deltaXCm),
        deltaGroup(p.deltaZCm),
        deltaGroup(p.deltaMs),
      ]),
    ),
  };
  return bucket.controls;
}

function disciplineIndex(season: PreparedDisciplineSeason): DisciplineIndex {
  let index = indexes.get(season);
  if (index !== undefined) return index;
  const batters = new Map<string, SampleBucket>();
  const days = new Map<string, SampleBucket>();
  for (const row of season.rows) {
    sampleBucket(batters, row.batterId).rows.push(row);
    sampleBucket(days, row.gameDate).rows.push(row);
  }
  for (const point of season.points) {
    sampleBucket(batters, point.batterId).points.push(point);
    sampleBucket(days, point.gameDate).points.push(point);
  }
  index = {
    batters,
    days,
    league: leagueBucket(season.points),
    dailyLeague: new Map(),
    recentControlDays: new Set(),
  };
  indexes.set(season, index);
  return index;
}

export function prepareDisciplineIndex(season: PreparedDisciplineSeason): void {
  leagueControls(disciplineIndex(season).league, season);
}

function subtractSample<T extends { swing: boolean }>(sample: T): WeightedDisciplineSample<T> {
  return { sample, pitches: -1, swings: -Number(sample.swing) };
}

function summarize(
  keys: readonly string[],
  selected: readonly PreparedPoint[],
  controls: readonly WeightedDisciplineSample<PreparedPoint>[],
  groupKey: (p: DisciplinePoint) => string | null,
): DisciplineGroup[] {
  const league = new Map<string, DisciplineTally>();
  const groupTotals = new Map<string, number>();
  for (const { sample, pitches, swings } of controls) {
    const group = groupKey(sample);
    if (group === null) continue;
    groupTotals.set(group, (groupTotals.get(group) ?? 0) + pitches);
    const key = JSON.stringify([group, stratum(sample)]);
    const entry = league.get(key) ?? { pitches: 0, swings: 0 };
    entry.pitches += pitches;
    entry.swings += swings;
    league.set(key, entry);
  }
  const groups = new Map(
    keys.map((key) => [
      key,
      {
        key,
        pitches: 0,
        swings: 0,
        whiffs: 0,
        matchedPitches: 0,
        matchedSwings: 0,
        expected: 0,
      },
    ]),
  );
  for (const p of selected) {
    const key = groupKey(p);
    if (key === null) continue;
    const g = groups.get(key);
    if (g === undefined) throw new Error("Unknown discipline group");
    g.pitches++;
    g.swings += Number(p.swing);
    g.whiffs += Number(p.whiff);
    const comparison = league.get(JSON.stringify([key, stratum(p)]));
    if (comparison !== undefined && comparison.pitches >= DISCIPLINE_MIN_CONTROLS) {
      g.matchedPitches++;
      g.matchedSwings += Number(p.swing);
      g.expected += comparison.swings / comparison.pitches;
    }
  }
  return [...groups.values()].map(({ expected, ...g }) => ({
    ...g,
    swingRate: rate(g.swings, g.pitches),
    whiffRate: rate(g.whiffs, g.swings),
    matchedSwingRate: rate(g.matchedSwings, g.matchedPitches),
    leaguePitches: groupTotals.get(g.key) ?? 0,
    leagueSwingRate: rate(expected, g.matchedPitches),
    difference: rate(g.matchedSwings - expected, g.matchedPitches),
  }));
}

function disciplineScope(season: number, query: DisciplineQuery) {
  if (query.season !== season) throw new Error("Discipline season mismatch");
  return resolveAnalysisScope({
    season,
    ...(query.competition === undefined ? {} : { competition: query.competition }),
    ...(query.dateFrom === undefined ? {} : { dateFrom: query.dateFrom }),
    ...(query.dateTo === undefined ? {} : { dateTo: query.dateTo }),
  });
}

function selectDisciplineSample(
  season: PreparedDisciplineSeason,
  batterId: string,
  query: DisciplineQuery,
) {
  const scope = disciplineScope(season.snapshot.season, query);
  const index = disciplineIndex(season);
  const batter = index.batters.get(batterId) ?? emptyBucket;
  const target = (p: Conditions & { gameDate: string }) =>
    matches(p, query) && inAnalysisPeriod(p.gameDate, scope);
  const datedLeague =
    query.leaguePeriod === "target" && (scope.dateFrom !== null || scope.dateTo !== null);
  const inLeague = datedLeague ? target : (p: Conditions) => matches(p, query);
  const buckets: {
    totals: LeagueBucket;
    samples: Pick<PreparedDisciplineSeason, "rows" | "points">;
  }[] = [];
  if (datedLeague) {
    for (const [date, samples] of index.days) {
      if (!inAnalysisPeriod(date, scope)) continue;
      let totals = index.dailyLeague.get(date);
      if (totals === undefined) {
        totals = leagueBucket(samples.points);
        index.dailyLeague.set(date, totals);
      }
      buckets.push({ samples, totals });
    }
  } else {
    buckets.push({ samples: season, totals: index.league });
  }
  const ownLeaguePoints = batter.points.filter(inLeague);
  const leagueLocationPitches =
    buckets.reduce(
      (count, { totals }) =>
        count +
        totals.counts.reduce(
          (n, { sample, pitches }) => n + (matches(sample, query) ? pitches : 0),
          0,
        ),
      0,
    ) - ownLeaguePoints.length;
  return {
    index,
    batter,
    targetRows: batter.rows.filter(target),
    selected: batter.points.filter(target),
    inLeague,
    buckets,
    ownLeaguePoints,
    leagueLocationPitches,
  };
}

function disciplineCoverage(
  targetRows: PreparedDisciplineSeason["rows"],
  selected: readonly Pick<PreparedPoint, "expectedInZone">[],
  leagueLocationPitches: number,
): DisciplineResponse["coverage"] {
  const eligible = targetRows.filter((p) => p.eligible).length;
  return {
    actualPitches: targetRows.length,
    excludedSituations: targetRows.length - eligible,
    missingLocation: eligible - selected.length,
    locationPitches: selected.length,
    comparisonPitches: selected.filter((p) => p.expectedInZone !== null).length,
    leagueLocationPitches,
  };
}

type PeriodPoint = Pick<
  PreparedPoint,
  "gameDate" | "balls" | "strikes" | "pitchType" | "stance" | "swing" | "whiff" | "expectedInZone"
>;

export interface PreparedDisciplinePeriodSeason {
  snapshot: Pick<PreparedDisciplineSeason["snapshot"], "season" | "sourceHash">;
  batters: ReadonlyMap<string, { rows: readonly PreparedRow[]; points: readonly PeriodPoint[] }>;
  league: readonly WeightedDisciplineSample<Conditions & { gameDate: string }>[];
}

export function prepareDisciplinePeriodSeason(
  season: PreparedDisciplineSeason,
): PreparedDisciplinePeriodSeason {
  const batters = new Map<string, { rows: readonly PreparedRow[]; points: PeriodPoint[] }>();
  const league = new Map<string, WeightedDisciplineSample<Conditions & { gameDate: string }>>();
  for (const [batterId, { rows, points }] of disciplineIndex(season).batters) {
    const periodPoints: PeriodPoint[] = [];
    for (const {
      gameDate,
      balls,
      strikes,
      pitchType,
      stance,
      swing,
      whiff,
      expectedInZone,
    } of points) {
      const key = JSON.stringify([gameDate, balls, strikes, pitchType, stance]);
      const count = league.get(key);
      if (count === undefined)
        league.set(key, {
          sample: { gameDate, balls, strikes, pitchType, stance },
          pitches: 1,
          swings: 0,
        });
      else count.pitches++;
      periodPoints.push({
        gameDate,
        balls,
        strikes,
        pitchType,
        stance,
        swing,
        whiff,
        expectedInZone,
      });
    }
    batters.set(batterId, { rows, points: periodPoints });
  }
  const { season: year, sourceHash } = season.snapshot;
  return { snapshot: { season: year, sourceHash }, batters, league: [...league.values()] };
}

export function summarizePreparedDisciplinePeriod(
  season: PreparedDisciplinePeriodSeason,
  batterId: string,
  query: DisciplineQuery,
): DisciplinePeriodInput {
  const scope = disciplineScope(season.snapshot.season, query);
  const target = (p: Conditions & { gameDate: string }) =>
    matches(p, query) && inAnalysisPeriod(p.gameDate, scope);
  const inLeague = query.leaguePeriod === "target" ? target : (p: Conditions) => matches(p, query);
  const batter = season.batters.get(batterId) ?? emptyBucket;
  const targetRows = batter.rows.filter(target);
  const selected = batter.points.filter(target);
  const leagueLocationPitches =
    season.league.reduce((n, { sample, pitches }) => n + (inLeague(sample) ? pitches : 0), 0) -
    batter.points.filter(inLeague).length;
  let mapSwings = 0;
  let mapWhiffs = 0;
  for (const pitch of selected) {
    mapSwings += Number(pitch.swing);
    mapWhiffs += Number(pitch.whiff);
  }
  return {
    query,
    batterId,
    sourceHash: season.snapshot.sourceHash,
    coverage: disciplineCoverage(targetRows, selected, leagueLocationPitches),
    conventionalBatter: conventionalCourseRates(targetRows),
    mapSwings,
    mapWhiffs,
  };
}

export function summarizeDisciplinePeriod(
  season: PreparedDisciplineSeason,
  batterId: string,
  query: DisciplineQuery,
): DisciplinePeriodInput {
  return summarizePreparedDisciplinePeriod(prepareDisciplinePeriodSeason(season), batterId, query);
}

export function analyzeBatterDiscipline(
  season: PreparedDisciplineSeason,
  batterId: string,
  query: DisciplineQuery,
): DisciplineResponse {
  const {
    index,
    batter,
    targetRows,
    selected,
    buckets,
    ownLeaguePoints,
    inLeague,
    leagueLocationPitches,
  } = selectDisciplineSample(season, batterId, query);
  const controls = ownLeaguePoints.map(subtractSample);
  const controlRows = batter.rows
    .filter((p) => p.eligible && p.inZone !== null && inLeague(p))
    .map(subtractSample);
  for (const { samples, totals } of buckets) {
    const league = leagueControls(totals, samples);
    if (totals !== index.league) {
      const recent = index.recentControlDays;
      recent.delete(totals);
      recent.add(totals);
      const oldest = recent.values().next().value;
      if (recent.size > 32 && oldest !== undefined) {
        delete oldest.controls;
        recent.delete(oldest);
      }
    }
    for (const item of league.points) if (matches(item.sample, query)) controls.push(item);
    for (const item of league.rows) if (matches(item.sample, query)) controlRows.push(item);
  }
  const summarizeGroups = (keys: string[], key: (p: DisciplinePoint) => string | null) =>
    summarize(keys, selected, controls, key);
  const deviation = (axis: "deltaXCm" | "deltaZCm" | "deltaMs") =>
    summarizeGroups(["0", "1", "2", "3", "4", "5"], (p) => deltaGroup(p[axis]));
  const summaryKeys = ["zone", "outside"];
  const reference = season.snapshot.reference;
  return {
    modelVersion: 1,
    query,
    batterId,
    sourceHash: season.snapshot.sourceHash,
    baseline:
      reference === null
        ? null
        : {
            sampleCount: reference.summary.sampleCount,
            arrivalMs: reference.summary.arrivalMs,
            firstGameDate: reference.summary.firstGameDate,
            lastGameDate: reference.summary.lastGameDate,
          },
    pitchTypes: [...new Set(batter.rows.map((p) => p.pitchType ?? "구종 미상"))].sort(),
    coverage: disciplineCoverage(targetRows, selected, leagueLocationPitches),
    summary: summarizeGroups(summaryKeys, (p) => (p.inZone ? "zone" : "outside")),
    courseComparison: compareDisciplineCourses(
      targetRows,
      controlRows,
      selected,
      controls,
      stratum,
      DISCIPLINE_MIN_CONTROLS,
    ),
    cells: summarizeGroups(
      Array.from({ length: 25 }, (_, i) => String(i)),
      (p) => String(p.cell),
    ),
    transitions: summarizeGroups(["in-in", "in-out", "out-in", "out-out"], (p) =>
      p.expectedInZone === null
        ? null
        : `${p.expectedInZone ? "in" : "out"}-${p.inZone ? "in" : "out"}`,
    ),
    deviations: {
      x: deviation("deltaXCm"),
      z: deviation("deltaZCm"),
      timing: deviation("deltaMs"),
    },
    points: selected.map(({ batterId: owner, ...p }) => {
      void owner;
      return p;
    }),
  };
}
