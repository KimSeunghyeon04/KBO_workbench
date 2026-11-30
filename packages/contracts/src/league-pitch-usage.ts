import { Type, type Static } from "@sinclair/typebox";
import { AnalysisScopeQuerySchema, AnalysisScopeSchema } from "./analysis-scope.js";
import { AnalysisSampleSchema } from "./analysis-sample.js";

const strict = { additionalProperties: false } as const;

export const LeaguePitchUsageQuerySchema = Type.Object(
  {
    season: AnalysisScopeQuerySchema.properties.season,
    competition: AnalysisScopeQuerySchema.properties.competition,
    sample: Type.Optional(AnalysisSampleSchema),
  },
  strict,
);
export const LeaguePitchUsageSchema = Type.Object(
  {
    scope: AnalysisScopeSchema,
    sourceHash: Type.String({ pattern: "^[a-f0-9]{64}$" }),
    types: Type.Array(
      Type.Object(
        { pitchType: Type.String({ minLength: 1 }), pitches: Type.Integer({ minimum: 1 }) },
        strict,
      ),
    ),
  },
  strict,
);

export type LeaguePitchUsageQuery = Static<typeof LeaguePitchUsageQuerySchema>;
export type LeaguePitchUsage = Static<typeof LeaguePitchUsageSchema>;
