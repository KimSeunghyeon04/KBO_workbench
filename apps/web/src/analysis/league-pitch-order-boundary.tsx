import { useMemo } from "react";
import { Outlet, useLocation, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Value } from "@sinclair/typebox/value";
import {
  LeaguePitchUsageQuerySchema,
  LeaguePitchUsageSchema,
  defaultAnalysisCompetition,
  resolveAnalysisSampleScope,
  canonicalStringify,
} from "@kbo/contracts";
import { requestJson } from "../api/transport";
import { selectedAnalysisCompetition } from "./analysis-scope";
import { useAnalysisSeasons } from "./analysis-seasons";
import { analysisQueryMeta } from "./analysis-query-meta";
import { createLeaguePitchOrder, LeaguePitchOrderContext } from "./league-pitch-order";
import { playerReportSample } from "./player-report-sample";
import { playerReportSampleMode } from "./player-analysis-navigation";

export function LeaguePitchOrderBoundary() {
  const [params] = useSearchParams();
  const { data: seasons } = useAnalysisSeasons();
  const requestedSeason = params.get("season");
  const mode = playerReportSampleMode(useLocation().pathname, params);
  const sample = mode === "aggregate" ? playerReportSample(params, mode) : undefined;
  const candidate = {
    season: requestedSeason === null ? seasons?.seasons[0] : Number(requestedSeason),
    competition: selectedAnalysisCompetition(params) ?? defaultAnalysisCompetition,
    ...(sample === undefined ? {} : { sample }),
  };
  const query = Value.Check(LeaguePitchUsageQuerySchema, candidate) ? candidate : undefined;
  const result = useQuery({
    queryKey: ["league-pitch-usage", query],
    enabled: query !== undefined,
    meta: query === undefined ? {} : analysisQueryMeta(query),
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      if (query === undefined) throw new Error("구종 순서 조회 범위가 올바르지 않습니다.");
      const search = new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)]));
      const usage = Value.Decode(
        LeaguePitchUsageSchema,
        await requestJson(`/api/v2/analysis/league-pitch-usage?${search}`, { signal }),
      );
      if (
        canonicalStringify(usage.scope) !== canonicalStringify(resolveAnalysisSampleScope(query))
      ) {
        throw new Error("구종 순서의 조회 범위가 다릅니다.");
      }
      return usage.types;
    },
  });
  const order = useMemo(
    () => createLeaguePitchOrder(result.data?.map(({ pitchType }) => pitchType) ?? []),
    [result.data],
  );
  return (
    <LeaguePitchOrderContext.Provider value={order}>
      {result.isError && (
        <p className="analysis-caption" role="status">
          리그 구종 순서를 읽지 못해 구종명으로 정렬합니다.{" "}
          <button type="button" className="analysis-button" onClick={() => void result.refetch()}>
            다시 확인
          </button>
        </p>
      )}
      <Outlet />
    </LeaguePitchOrderContext.Provider>
  );
}
