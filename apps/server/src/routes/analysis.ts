import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import type {
  AnalysisCoverageWorkspace,
  DisciplinePreparedWorkspace,
  PitchReferenceWorkspace,
  PitchCalibrationWorkspace,
  RunExpectancyWorkspace,
  ParkEnvironmentWorkspace,
  PitchQualityWorkspace,
  MatchupModelWorkspace,
  PitchOutcomeSnapshot,
} from "@kbo/persistence";
import { createPitchAnalysisComputation } from "../pitch-analysis-computation.js";
import { ComputationPool } from "../computation-pool.js";
import { BoundedReadCache } from "../bounded-read-cache.js";
import type { RouteContext } from "./context.js";
import { pitchAnalysisRoutes } from "./pitch-analysis.js";
import { batterDisciplineRoutes } from "./batter-discipline.js";
import { analysisCoverageRoutes } from "./analysis-coverage.js";
import { playerStatisticsRoutes } from "./player-statistics.js";
import { batterProfileRoutes } from "./batter-profile.js";
import { pitcherChangesRoutes } from "./pitcher-changes.js";
import { pitchSequenceRoutes } from "./pitch-sequences.js";
import { baserunningAnalysisRoutes } from "./baserunning-analysis.js";
import { pitcherWorkloadRoutes } from "./pitcher-workload.js";
import { matchupRoutes } from "./matchups.js";
import { runValueRoutes } from "./run-value.js";
import { pitchQualityRoutes } from "./pitch-quality.js";
import { parkEnvironmentRoutes } from "./park-environment.js";
import { pitchLocationRoutes } from "./pitch-location.js";
import { pitchAnglesRoutes } from "./pitch-angles.js";
import { pitchReleaseRoutes } from "./pitch-release.js";
import { leaguePitchUsageRoutes } from "./league-pitch-usage.js";
import type { AnalysisPreparationManager } from "../jobs/analysis-preparation-manager.js";

type Options = Pick<RouteContext, "pool"> & {
  careerRoot?: string;
  summaries: Pick<AnalysisCoverageWorkspace, "read" | "write">;
  references: Pick<PitchReferenceWorkspace, "getOrCreate">;
  disciplinePrepared: Pick<DisciplinePreparedWorkspace, "read" | "write">;
  calibrations: Pick<PitchCalibrationWorkspace, "getOrCreate">;
  runModels: Pick<RunExpectancyWorkspace, "read" | "readCount" | "readWin">;
  qualityModels: Pick<PitchQualityWorkspace, "read">;
  matchupModels: Pick<MatchupModelWorkspace, "read">;
  parkModels: Pick<ParkEnvironmentWorkspace, "read">;
  preparation?: Pick<AnalysisPreparationManager, "attachReadPreparation">;
};
/** Composition only: trajectory and fixed-model consumers share a bounded CPU pool. */
export const analysisRoutes: FastifyPluginAsyncTypebox<Options> = async (app, context) => {
  const workers = new ComputationPool(1, 16);
  const computation = createPitchAnalysisComputation(workers);
  const outcomeSamples = new BoundedReadCache<PitchOutcomeSnapshot>(16 * 1024 * 1024, 32, 300_000);
  const prepareSeason: ((season: number, signal: AbortSignal) => Promise<void>)[] = [];
  await app.register(pitchAnalysisRoutes, { ...context, computation });
  await app.register(batterDisciplineRoutes, {
    pool: context.pool,
    references: context.references,
    disciplinePrepared: context.disciplinePrepared,
    computeReference: computation.reference,
    onPrepare: (prepare) => prepareSeason.push(prepare),
  });
  await app.register(analysisCoverageRoutes, {
    pool: context.pool,
    calibrations: context.calibrations,
    calibrate: computation.calibration,
    summaries: context.summaries,
    onPrepare: (prepare) => prepareSeason.push(prepare),
  });
  if (context.preparation !== undefined) {
    const detach = context.preparation.attachReadPreparation(async (season, signal) => {
      const errors: unknown[] = [];
      for (const prepare of prepareSeason) {
        signal.throwIfAborted();
        try {
          await prepare(season, signal);
        } catch (error: unknown) {
          signal.throwIfAborted();
          errors.push(error);
        }
      }
      if (errors.length > 0)
        throw new AggregateError(errors, `${season} season reads preparation failed`);
    });
    app.addHook("preClose", async () => detach());
  }
  await app.register(playerStatisticsRoutes, {
    pool: context.pool,
    ...(context.careerRoot === undefined ? {} : { careerRoot: context.careerRoot }),
  });
  await app.register(pitchLocationRoutes, { pool: context.pool, outcomeSamples });
  await app.register(leaguePitchUsageRoutes, { pool: context.pool });
  await app.register(pitchAnglesRoutes, { pool: context.pool, computation: workers });
  await app.register(pitchReleaseRoutes, { pool: context.pool, computation: workers });
  await app.register(runValueRoutes, { pool: context.pool, models: context.runModels });
  await app.register(pitchQualityRoutes, {
    pool: context.pool,
    models: context.qualityModels,
    computation: workers,
  });
  await app.register(parkEnvironmentRoutes, { pool: context.pool, models: context.parkModels });
  await app.register(matchupRoutes, {
    pool: context.pool,
    models: context.matchupModels,
    computation: workers,
  });
  await app.register(pitcherWorkloadRoutes, { pool: context.pool, computation: workers });
  await app.register(baserunningAnalysisRoutes, { pool: context.pool });
  await app.register(pitchSequenceRoutes, { pool: context.pool, computation: workers });
  await app.register(pitcherChangesRoutes, { ...context, computation });
  await app.register(batterProfileRoutes, { pool: context.pool, outcomeSamples });
  app.addHook("onClose", async () => {
    outcomeSamples.clear();
    await workers.close();
  });
};
