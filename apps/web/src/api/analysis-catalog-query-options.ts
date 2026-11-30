import { analysisQueryMeta } from "../analysis/analysis-query-meta";
import { defaultAnalysisCompetition, type AnalysisScopeOptions } from "@kbo/contracts";
import { getDisciplineCatalog } from "./batter-discipline-client";
import { getPitchAnalysisCatalog } from "./pitch-analysis-client";

function catalogQueryOptions<Role extends "pitchers" | "batters">(
  role: Role,
  season: number,
  options: AnalysisScopeOptions & { sample?: string },
) {
  const scope = {
    season,
    competition: options.competition ?? defaultAnalysisCompetition,
    dateFrom: options.dateFrom ?? null,
    dateTo: options.dateTo ?? null,
    ...(options.sample === undefined ? {} : { sample: options.sample }),
  };
  return {
    queryKey: ["analysis-catalog", role, scope] as const,
    meta: analysisQueryMeta(scope),
    // AnalysisRefreshBoundary invalidates the catalog when its season changes.
    refetchOnWindowFocus: false,
  };
}

export function pitcherCatalogQueryOptions(
  season: number,
  options: AnalysisScopeOptions & { sample?: string },
) {
  return {
    ...catalogQueryOptions("pitchers", season, options),
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      getPitchAnalysisCatalog(season, signal, options),
  };
}

export function batterCatalogQueryOptions(
  season: number,
  options: AnalysisScopeOptions & { sample?: string },
) {
  return {
    ...catalogQueryOptions("batters", season, options),
    queryFn: ({ signal }: { signal: AbortSignal }) => getDisciplineCatalog(season, signal, options),
  };
}
