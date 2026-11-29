import type { Pool } from "pg";
import { Value } from "@sinclair/typebox/value";
import {
  LeaguePitchUsageQuerySchema,
  LeaguePitchUsageSchema,
  resolveAnalysisScope,
  type LeaguePitchUsage,
  type LeaguePitchUsageQuery,
} from "@kbo/contracts";
import {
  analysisScopeParameters,
  analysisSourceHash,
  scopedAnalysisGamesSql,
} from "./analysis-scope.js";
import { withAnalysisSnapshot } from "./analysis-snapshot.js";

interface UsageCache {
  get(key: string): Promise<LeaguePitchUsage> | undefined;
  load(key: string, read: () => Promise<LeaguePitchUsage>): Promise<LeaguePitchUsage>;
}

export function readLeaguePitchUsage(pool: Pool, input: LeaguePitchUsageQuery, cache?: UsageCache) {
  const scope = resolveAnalysisScope(Value.Decode(LeaguePitchUsageQuerySchema, input));
  return withAnalysisSnapshot(pool, async (client, release) => {
    const sourceHash = await analysisSourceHash(client, scope);
    const cached = cache?.get(sourceHash);
    if (cached !== undefined) {
      await release();
      return cached;
    }
    const read = async () => {
      const { rows } = await client.query<Record<string, unknown>>(
        `WITH selected_games AS MATERIALIZED (${scopedAnalysisGamesSql()})
         SELECT p.pitch_type AS "pitchType", count(*)::integer AS pitches
         FROM selected_games r
         JOIN baseball.pitch_facts p USING (game_id, revision)
         WHERE p.actual AND p.pitch_type IS NOT NULL
         GROUP BY p.pitch_type
         ORDER BY count(*) DESC, p.pitch_type COLLATE "C"`,
        analysisScopeParameters(scope),
      );
      return Value.Decode(LeaguePitchUsageSchema, { scope, sourceHash, types: rows });
    };
    return cache === undefined ? read() : cache.load(sourceHash, read);
  });
}
