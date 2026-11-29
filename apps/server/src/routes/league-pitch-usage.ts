import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import {
  ApiErrorSchema,
  LeaguePitchUsageQuerySchema,
  LeaguePitchUsageSchema,
  type LeaguePitchUsage,
} from "@kbo/contracts";
import { readLeaguePitchUsage } from "@kbo/persistence";
import { BoundedReadCache } from "../bounded-read-cache.js";
import type { RouteContext } from "./context.js";

export const leaguePitchUsageRoutes: FastifyPluginAsyncTypebox<Pick<RouteContext, "pool">> = async (
  app,
  { pool },
) => {
  const cache = new BoundedReadCache<LeaguePitchUsage>(512 * 1024, 64, 300_000);
  app.addHook("onClose", async () => cache.clear());
  app.get(
    "/api/v2/analysis/league-pitch-usage",
    {
      schema: {
        querystring: LeaguePitchUsageQuerySchema,
        response: { 200: LeaguePitchUsageSchema, 400: ApiErrorSchema, 500: ApiErrorSchema },
      },
    },
    (request) => readLeaguePitchUsage(pool, request.query, cache),
  );
};
