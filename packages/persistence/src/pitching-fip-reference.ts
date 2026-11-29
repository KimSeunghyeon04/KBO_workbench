import { Type } from "@sinclair/typebox";
import { Value } from "@sinclair/typebox/value";
import type { PoolClient } from "pg";
import {
  hasRegularSeasonFipWeights,
  regularSeasonFipReference,
  type FipReference,
} from "@kbo/game-core";

const count = Type.Integer({ minimum: 0 });
const leagueRows = Type.Array(
  Type.Object(
    {
      season: count,
      outsRecorded: count,
      earnedRuns: Type.Union([count, Type.Null()]),
      walks: count,
      hitByPitch: count,
      strikeouts: count,
      homeRuns: count,
    },
    { additionalProperties: false },
  ),
);

export async function readFipReferences(client: PoolClient, seasons: readonly number[]) {
  const supported = [...new Set(seasons.filter(hasRegularSeasonFipWeights))];
  const references = new Map<number, FipReference>();
  if (supported.length === 0) return references;

  const { rows } = await client.query(
    `WITH games AS MATERIALIZED (
       SELECT season, game_id, revision
       FROM analytics.current_analysis_games
       WHERE competition='regular' AND season=ANY($1::integer[])
     ), pitching AS (
       SELECT g.season, sum(p.outs_recorded)::integer AS "outsRecorded",
         CASE WHEN bool_and(p.official_earned_runs IS NOT NULL)
           THEN sum(p.official_earned_runs)::integer END AS "earnedRuns",
         sum(p.walks)::integer AS walks, sum(p.hit_by_pitch)::integer AS "hitByPitch",
         sum(p.strikeouts)::integer AS strikeouts
       FROM games g JOIN baseball.pitcher_game_facts p USING(game_id, revision)
       GROUP BY g.season
     ), homers AS (
       SELECT g.season, count(*)::integer AS "homeRuns"
       FROM games g JOIN baseball.plate_appearance_facts p USING(game_id, revision)
       WHERE p.completed AND p.counts_as_batter_faced AND p.result='home_run'
       GROUP BY g.season
     )
     SELECT p.*, coalesce(h."homeRuns", 0) AS "homeRuns"
     FROM pitching p LEFT JOIN homers h USING(season)`,
    [supported],
  );
  for (const row of Value.Decode(leagueRows, rows)) {
    const reference = regularSeasonFipReference(row.season, row);
    if (reference !== undefined) references.set(row.season, reference);
  }
  return references;
}
