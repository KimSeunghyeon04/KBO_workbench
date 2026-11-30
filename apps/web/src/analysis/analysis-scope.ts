import {
  AnalysisSampleScopeQuerySchema,
  defaultAnalysisCompetition,
  resolveAnalysisSampleScope,
  type AnalysisScopeOptions,
} from "@kbo/contracts";
import { Value } from "@sinclair/typebox/value";

export function selectedAnalysisCompetition(params: URLSearchParams) {
  const value = params.get("competition");
  // Older analysis links used the combined scope. Reopen them with the current default.
  return value === "all" ? defaultAnalysisCompetition : value;
}

export function analysisScopeParams(params: URLSearchParams): URLSearchParams {
  const scope = new URLSearchParams();
  for (const key of ["competition", "dateFrom", "dateTo"]) {
    const value = key === "competition" ? selectedAnalysisCompetition(params) : params.get(key);
    if (value !== null && (value !== "" || key === "competition")) scope.set(key, value);
  }
  return scope;
}

export function scopeFromParams(
  season: number,
  params: URLSearchParams,
  sample?: string,
): { options: AnalysisScopeOptions; error: string | null } {
  const candidate = {
    season,
    ...Object.fromEntries(analysisScopeParams(params)),
  };
  if (!Value.Check(AnalysisSampleScopeQuerySchema, candidate))
    return { options: {}, error: "분석 범위가 올바르지 않습니다." };
  try {
    resolveAnalysisSampleScope({ ...candidate, ...(sample === undefined ? {} : { sample }) });
  } catch (error) {
    return { options: {}, error: error instanceof Error ? error.message : "잘못된 분석 범위" };
  }
  const { season: unused, ...options } = candidate;
  void unused;
  return { options, error: null };
}

export type AnalysisPlayerSelection = Partial<Record<"pitcher" | "batter", string>>;

export function changeAnalysisParams(
  params: URLSearchParams,
  key: string,
  value: string,
  currentPlayers: AnalysisPlayerSelection = {},
): URLSearchParams {
  const next = new URLSearchParams(params);
  if (value === "") next.delete(key);
  else next.set(key, value);
  if (key === "season") {
    for (const dependent of ["dateFrom", "dateTo"]) next.delete(dependent);
    // A legacy URL may omit the currently displayed default player. Make that
    // selection explicit before the new season's catalog chooses another default.
    for (const role of ["pitcher", "batter"] as const) {
      const id = currentPlayers[role];
      if (!next.has(role) && id) next.set(role, id);
    }
  }
  return next;
}

// Carry only the shared scope: player selection, sorting and chart settings belong
// to the source page and must not leak into another analysis.
export function analysisScopeSearch(season: number, options: AnalysisScopeOptions): string {
  return new URLSearchParams(
    Object.entries({ season, ...options }).map(([key, value]) => [key, String(value)]),
  ).toString();
}
