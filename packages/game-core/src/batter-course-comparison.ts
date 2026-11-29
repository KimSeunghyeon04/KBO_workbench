import type {
  DisciplineCourseComparison,
  DisciplineCourseRates,
  DisciplinePoint,
  DisciplineRow,
} from "@kbo/contracts";

type CourseRow = Pick<DisciplineRow, "eligible" | "inZone" | "swing">;
export interface DisciplineTally {
  pitches: number;
  swings: number;
}
export interface WeightedDisciplineSample<T> extends DisciplineTally {
  sample: T;
}
const rate = (n: number, d: number): number | null => (d === 0 ? null : n / d);

function courseRates(
  rows: Iterable<WeightedDisciplineSample<Pick<CourseRow, "inZone">>>,
): DisciplineCourseRates {
  let zonePitches = 0;
  let zoneSwings = 0;
  let outsidePitches = 0;
  let outsideSwings = 0;
  for (const { sample, pitches, swings } of rows) {
    if (sample.inZone === null) continue;
    if (sample.inZone) {
      zonePitches += pitches;
      zoneSwings += swings;
    } else {
      outsidePitches += pitches;
      outsideSwings += swings;
    }
  }
  const pitches = zonePitches + outsidePitches;
  const swings = zoneSwings + outsideSwings;
  return {
    pitches,
    swings,
    zonePitches,
    zoneSwings,
    outsidePitches,
    outsideSwings,
    zoneRate: rate(zonePitches, pitches),
    swingRate: rate(swings, pitches),
    chaseRate: rate(outsideSwings, outsidePitches),
    zoneSwingRate: rate(zoneSwings, zonePitches),
  };
}

export function conventionalCourseRates(rows: readonly CourseRow[]): DisciplineCourseRates {
  return courseRates(rows.filter((p) => p.eligible).map(unitDisciplineSample));
}

export function unitDisciplineSample<T extends { swing: boolean }>(
  sample: T,
): WeightedDisciplineSample<T> {
  return { sample, pitches: 1, swings: Number(sample.swing) };
}

export function compareDisciplineCourses(
  targetRows: readonly CourseRow[],
  controlRows: readonly WeightedDisciplineSample<CourseRow>[],
  selected: readonly DisciplinePoint[],
  controls: readonly WeightedDisciplineSample<DisciplinePoint>[],
  stratum: (p: DisciplinePoint) => string,
  minControls: number,
): DisciplineCourseComparison {
  const target = selected.filter((p) => p.expectedInZone !== null);
  const league = controls.filter(({ sample }) => sample.expectedInZone !== null);
  const course = new Map<string, DisciplineTally>();
  const expectation = new Map<string, DisciplineTally>();
  const add = (map: Map<string, DisciplineTally>, key: string, p: DisciplineTally) => {
    const count = map.get(key) ?? { pitches: 0, swings: 0 };
    count.pitches += p.pitches;
    count.swings += p.swings;
    map.set(key, count);
  };
  for (const p of league) {
    if (p.sample.inZone) continue;
    const key = stratum(p.sample);
    add(course, key, p);
    add(expectation, JSON.stringify([key, p.sample.expectedInZone]), p);
  }
  const keys = ["outside", "in-out", "out-out"] as const;
  const tallies = keys.map((key) => ({
    key,
    pitches: 0,
    swings: 0,
    matchedPitches: 0,
    matchedSwings: 0,
    courseExpected: 0,
    expectationExpected: 0,
  }));
  for (const p of target) {
    if (p.inZone) continue;
    const key = stratum(p);
    const c = course.get(key);
    const e = expectation.get(JSON.stringify([key, p.expectedInZone]));
    for (const g of tallies) {
      if (g.key !== "outside" && g.key !== (p.expectedInZone ? "in-out" : "out-out")) continue;
      g.pitches++;
      g.swings += Number(p.swing);
      // Both estimates must describe the same target pitches and use the same eligible
      // league pool. Only the additional expected-zone condition changes between them.
      if (c === undefined || e === undefined || c.pitches < minControls || e.pitches < minControls)
        continue;
      g.matchedPitches++;
      g.matchedSwings += Number(p.swing);
      g.courseExpected += c.swings / c.pitches;
      g.expectationExpected += e.swings / e.pitches;
    }
  }
  return {
    conventional: {
      batter: conventionalCourseRates(targetRows),
      league: courseRates(controlRows),
    },
    common: { batter: courseRates(target.map(unitDisciplineSample)), league: courseRates(league) },
    paired: tallies.map(({ courseExpected, expectationExpected, ...g }) => ({
      ...g,
      matchedSwingRate: rate(g.matchedSwings, g.matchedPitches),
      courseLeagueSwingRate: rate(courseExpected, g.matchedPitches),
      expectationLeagueSwingRate: rate(expectationExpected, g.matchedPitches),
      courseDifference: rate(g.matchedSwings - courseExpected, g.matchedPitches),
      expectationDifference: rate(g.matchedSwings - expectationExpected, g.matchedPitches),
    })),
  };
}
