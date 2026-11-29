import { Type, type Static } from "@sinclair/typebox";
import {
  BatterProfileQuerySchema,
  PitchLocationResponseSchema,
  PitchRateGroupSchema,
  TerminalPaRowSchema,
} from "./pitch-outcomes.js";
const strict = { additionalProperties: false } as const;
const count = Type.Integer({ minimum: 0 }),
  nullable = Type.Union([Type.Number(), Type.Null()]);
export const TerminalBattingGroupSchema = Type.Object(
  {
    key: Type.String(),
    pa: count,
    ab: count,
    hits: count,
    totalBases: count,
    walks: count,
    strikeouts: count,
    hitByPitch: count,
    homeRuns: count,
    avg: nullable,
    slg: nullable,
  },
  strict,
);
const BatterCourseGroupSchema = Type.Object(
  {
    ab: count,
    hits: count,
    totalBases: count,
    extraBases: count,
    doubles: count,
    triples: count,
    homeRuns: count,
    babipHits: count,
    babipBalls: count,
    avg: nullable,
    babip: nullable,
    slg: nullable,
    iso: nullable,
    homeRunRate: nullable,
    fouls: count,
    foulRate: nullable,
    contacts: count,
    contactRate: nullable,
  },
  strict,
);
export const BatterProfileResponseSchema = Type.Object(
  {
    ...Type.Omit(PitchLocationResponseSchema, ["pitcherId", "arsenal"]).properties,
    query: BatterProfileQuerySchema,
    batterId: Type.String({ minLength: 1 }),
    bySpeed: Type.Array(PitchRateGroupSchema),
    course: Type.Object(
      {
        pitchTypes: Type.Array(Type.Union([Type.String({ minLength: 1 }), Type.Null()])),
        total: BatterCourseGroupSchema,
        cells: Type.Array(BatterCourseGroupSchema, { minItems: 25, maxItems: 25 }),
        zoneContacts: count,
        outsideContacts: count,
        zoneContactRate: nullable,
        outsideContactRate: nullable,
      },
      strict,
    ),
    plateAppearances: Type.Object(
      {
        total: TerminalBattingGroupSchema,
        byTerminalType: Type.Array(TerminalBattingGroupSchema),
        partial: count,
        unattributed: count,
        rows: Type.Array(
          Type.Object({ ...TerminalPaRowSchema.properties, terminalType: Type.String() }, strict),
          { maxItems: 10000 },
        ),
      },
      strict,
    ),
  },
  strict,
);
export type TerminalBattingGroup = Static<typeof TerminalBattingGroupSchema>;
export type BatterProfileResponse = Static<typeof BatterProfileResponseSchema>;
