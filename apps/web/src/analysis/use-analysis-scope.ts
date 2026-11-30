import { useAnalysisSeason } from "./analysis-seasons";
import { useLocation, useSearchParams } from "react-router-dom";
import { changeAnalysisParams, scopeFromParams } from "./analysis-scope";
import { playerReportSampleMode, playerScopeParams } from "./player-analysis-navigation";
import { playerReportSample } from "./player-report-sample";

// These analyses share the regular-season default. Legacy shape/discipline pages keep
// their all-games default and their own season/selection rules.
export function useAnalysisScope({
  throughSeasonEnd = false,
}: {
  throughSeasonEnd?: boolean;
} = {}) {
  const [params, setParams] = useSearchParams();
  const path = useLocation().pathname;
  const mode = playerReportSampleMode(path, params);
  const sample = mode === undefined ? undefined : playerReportSample(params, mode);
  const season = useAnalysisSeason(params.get("season"));
  const selected = playerScopeParams(path, params);
  if (throughSeasonEnd && !selected.has("dateTo")) selected.set("dateTo", `${season}-12-31`);
  const scope = scopeFromParams(season, selected, sample);

  function change(key: string, value: string): void {
    setParams(changeAnalysisParams(params, key, value));
  }

  return { params, selected, season, scope, sample, change, setParams };
}
