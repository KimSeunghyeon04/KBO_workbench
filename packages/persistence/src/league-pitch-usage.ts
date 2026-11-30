import type { Pool } from "pg";
import { Value } from "@sinclair/typebox/value";
import {
  LeaguePitchUsageQuerySchema,
  LeaguePitchUsageSchema,
  resolveAnalysisSampleScope,
  canonicalStringify,
  type LeaguePitchUsage,
  type LeaguePitchUsageQuery,
} from "@kbo/contracts";
import { analysisGameSelection, analysisSourceHash } from "./analysis-scope.js";
import { withAnalysisSnapshot } from "./analysis-snapshot.js";

interface UsageCache {
  get(key: string): Promise<LeaguePitchUsage> | undefined;
  load(key: string, read: () => Promise<LeaguePitchUsage>): Promise<LeaguePitchUsage>;
}

export function readLeaguePitchUsage(pool: Pool, input: LeaguePitchUsageQuery, cache?: UsageCache) {
  const scope = resolveAnalysisSampleScope(Value.Decode(LeaguePitchUsageQuerySchema, input));
  const selection = analysisGameSelection(scope);
  const games =
    scope.sample === undefined || scope.sample === "career"
      ? selection.games()
      : `
    SELECT r.game_id,r.revision FROM analytics.current_analysis_games r
    WHERE r.competition=$2 AND r.season IN (${selection.games("r.season")})`;
  return withAnalysisSnapshot(pool, async (client, release) => {
    const sourceHash = await analysisSourceHash(
      client,
      scope.sample === undefined ? scope : { ...scope, sample: "career" },
    );
    const key = canonicalStringify([scope, sourceHash]);
    const cached = cache?.get(key);
    if (cached !== undefined) {
      await release();
      return cached;
    }
    const read = async () => {
      const { rows } = await client.query<Record<string, unknown>>(
        `WITH selected_games AS MATERIALIZED (${games})
         SELECT p.pitch_type AS "pitchType", count(*)::integer AS pitches
         FROM selected_games r
         JOIN baseball.pitch_facts p USING (game_id, revision)
         WHERE p.actual AND p.pitch_type IS NOT NULL
         GROUP BY p.pitch_type
         ORDER BY count(*) DESC, p.pitch_type COLLATE "C"`,
        selection.parameters,
      );
      return Value.Decode(LeaguePitchUsageSchema, { scope, sourceHash, types: rows });
    };
    return cache === undefined ? read() : cache.load(key, read);
  });
}
