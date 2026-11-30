import type { PlayerSeasonStatisticsResponse } from "@kbo/contracts";
import {
  formatInnings,
  formatRelativeBattingValue,
  formatStatNumber,
  relativeBattingValueNote,
  relativePitchingValueNote,
  fipNote,
} from "./statistics-format";
import { PlayerRecordTable } from "./player-record-table";

function SeasonTable({
  label,
  columns,
  rows,
}: {
  label: string;
  columns: readonly string[];
  rows: readonly {
    season: number | "통산";
    teams: readonly string[];
    values: readonly (string | number)[];
  }[];
}) {
  return (
    <PlayerRecordTable
      label={label}
      columns={["연도", "팀", ...columns]}
      rows={rows.map(({ season, teams, values }) => ({
        id: season,
        heading: season,
        values: [teams.join(" · "), ...values],
      }))}
    />
  );
}

export function PlayerSeasonRecords({
  batting,
  pitching,
  careerBatting,
  careerPitching,
}: Pick<
  PlayerSeasonStatisticsResponse,
  "batting" | "pitching" | "careerBatting" | "careerPitching"
>) {
  const both = batting.length > 0 && pitching.length > 0;
  const allBatting = careerBatting
    ? [
        { ...careerBatting, season: "통산" as const, teams: [], relativeBattingValue: null },
        ...batting,
      ]
    : batting;
  const allPitching = careerPitching
    ? [
        {
          ...careerPitching,
          season: "통산" as const,
          teams: [],
          fip: null,
          relativePitchingValue: null,
        },
        ...pitching,
      ]
    : pitching;
  return (
    <div className="player-season-records">
      {batting.length > 0 && (
        <section aria-label="타자 기본 기록">
          {both && <h2>타격</h2>}
          <SeasonTable
            label="연도별 타격 성적"
            columns={["경기", "타석", "홈런", "타율", "출루율", "장타율", "OPS", "상대 타격가치"]}
            rows={allBatting.map((row) => ({
              season: row.season,
              teams: row.teams,
              values: [
                row.games,
                row.plateAppearances,
                row.homeRuns,
                formatStatNumber(row.avg),
                formatStatNumber(row.obp),
                formatStatNumber(row.slg),
                formatStatNumber(row.ops),
                formatRelativeBattingValue(row.relativeBattingValue),
              ],
            }))}
          />
          <p className="analysis-caption">{relativeBattingValueNote}</p>
        </section>
      )}
      {pitching.length > 0 && (
        <section aria-label="투수 기본 기록">
          {both && <h2>투구</h2>}
          <SeasonTable
            label="연도별 투구 성적"
            columns={[
              "경기",
              "이닝",
              "상대 타자",
              "삼진",
              "볼넷",
              "평균자책점",
              "FIP",
              "상대 피타격가치",
              "자책점 확인 경기",
            ]}
            rows={allPitching.map((row) => ({
              season: row.season,
              teams: row.teams,
              values: [
                row.games,
                formatInnings(row.outsRecorded),
                row.battersFaced,
                row.strikeouts,
                row.walks,
                formatStatNumber(row.era, 2),
                formatStatNumber(row.fip, 2),
                formatRelativeBattingValue(row.relativePitchingValue),
                `${row.knownErGames}/${row.games}`,
              ],
            }))}
          />
          <p className="analysis-caption">{relativePitchingValueNote}</p>
          {pitching.some((row) => row.fip !== null) && (
            <p className="analysis-caption">{fipNote}</p>
          )}
          {pitching.some((row) => row.knownErGames < row.games) && (
            <p className="analysis-caption">
              자책점이 미확인된 경기가 있으면 평균자책점은 —입니다.
            </p>
          )}
        </section>
      )}
    </div>
  );
}
