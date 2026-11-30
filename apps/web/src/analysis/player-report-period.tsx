import { useLocation, useNavigate } from "react-router-dom";
import { AnalysisSeasonOptions } from "./analysis-seasons";
import { AnalysisScopeFields, analysisScopeSummary } from "./analysis-scope-fields";
import { changeAnalysisParams, type AnalysisPlayerSelection } from "./analysis-scope";
import { PlayerReportQueryEditor } from "./player-report-query-editor";
import { changePlayerReportSample } from "./player-report-sample";
import { findDirectoryPlayer, usePlayerDirectory } from "./player-directory";
import {
  changePlayerAnalysisTarget,
  changePlayerReport,
  playerRoleForPath,
} from "./player-analysis-navigation";
import { useAnalysisScope } from "./use-analysis-scope";
import "../styles/player-analysis-frame.css";

export function PlayerReportPeriod({
  mode,
  players = {},
}: {
  mode: "games" | "aggregate" | "readonly";
  players?: AnalysisPlayerSelection;
}) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { params, season, scope, sample, setParams } = useAnalysisScope();
  const directory = usePlayerDirectory();
  const role = playerRoleForPath(pathname, params);
  const player = findDirectoryPlayer(
    directory.data,
    params.get("player"),
    role === null ? null : (params.get(role) ?? players[role] ?? null),
  );
  const scopedDates = params.has("dateFrom") || params.has("dateTo");

  function pinPlayers(next: URLSearchParams) {
    for (const [role, id] of Object.entries(players)) if (id && !next.has(role)) next.set(role, id);
    return next;
  }

  function chooseSample(value: string) {
    setParams(pinPlayers(changePlayerReportSample(params, value)), { preventScrollReset: true });
  }

  function chooseSeason(value: string) {
    if (value === "career") {
      chooseSample(value);
      return;
    }
    const next = pinPlayers(changePlayerReportSample(params));
    if (player) {
      navigate(changePlayerReport(pathname, next, player, Number(value), season, players), {
        preventScrollReset: true,
      });
    } else {
      setParams(changePlayerAnalysisTarget(pathname, next, "season", value, players), {
        preventScrollReset: true,
      });
    }
  }

  if (mode === "readonly") {
    const custom = sample !== undefined && sample !== "career";
    return (
      <p className="player-report-period-summary">
        <strong>조회 기간</strong>{" "}
        {scope.error ??
          (custom
            ? analysisScopeSummary(params, false)
            : `${analysisScopeSummary(params, false)} · ${sample === "career" ? "통산" : `${season} 시즌`}`)}
        {scopedDates && !custom && (
          <>
            {" "}
            · {params.get("dateFrom") ?? "시작 제한 없음"} ~{" "}
            {params.get("dateTo") ?? "종료 제한 없음"}
          </>
        )}
        {custom && (
          <>
            {" "}
            · <code>{sample}</code>
          </>
        )}
      </p>
    );
  }

  return (
    <div className="player-analysis-scope player-report-period" role="group" aria-label="조회 기간">
      <label>
        조회 기간
        <select
          className="player-analysis-season"
          aria-label="분석 시즌"
          value={sample === undefined ? season : sample === "career" ? "career" : "query"}
          onChange={(event) => chooseSeason(event.target.value)}
        >
          <option value="career">통산</option>
          {sample !== undefined && sample !== "career" && (
            <option value="query" disabled>
              상세 쿼리
            </option>
          )}
          {player ? (
            <>
              {!player.seasons.some((entry) => entry.season === season) && (
                <option value={season} disabled>
                  {season} 시즌
                </option>
              )}
              {player.seasons.map((entry) => (
                <option key={entry.season} value={entry.season}>
                  {entry.season} 시즌
                </option>
              ))}
            </>
          ) : (
            <AnalysisSeasonOptions season={season} labelSuffix=" 시즌" />
          )}
        </select>
      </label>
      <AnalysisScopeFields
        params={params}
        onChange={(key, value) =>
          setParams(pinPlayers(changeAnalysisParams(params, key, value)), {
            preventScrollReset: true,
          })
        }
        showDates={mode === "games" || scopedDates}
      />
      {mode === "aggregate" && (
        <PlayerReportQueryEditor sample={sample} season={season} onApply={chooseSample} />
      )}
    </div>
  );
}
