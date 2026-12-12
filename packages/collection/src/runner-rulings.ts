import { Value } from "@sinclair/typebox/value";
import {
  RunnerStealRulingSchema,
  type RunnerAdvanceEvent,
  type StagingGameDocumentV2,
} from "@kbo/contracts";
import { hashRawGameBundle } from "./mapper.js";
import { runnerContextDecision } from "./naver/lexicon.js";
import { sourceRowReader } from "./naver/source-row-reader.js";
import type { RawGameBundle } from "./types.js";

/** Re-evaluate only the old normalizer's steal rulings. Never replace a play link or a physical movement. */
export function buildNaverRunnerRulingCorrections(
  document: StagingGameDocumentV2,
  bundle: RawGameBundle,
) {
  if (
    bundle.gameId !== document.metadata.gameId ||
    hashRawGameBundle(bundle) !== document.source.sourceBundleHash
  )
    throw new Error("주루 원문과 경기 또는 원천 해시가 다릅니다.");
  const readRow = sourceRowReader(bundle);
  const replacements: RunnerAdvanceEvent[] = [];
  const conflicts: string[] = [];
  for (const event of document.events) {
    if (event.kind !== "runner_advance" || event.identity.kind === "manual") continue;
    const identity = event.identity;
    const prior = event.payload.context;
    const row = readRow(identity);
    if (
      !row ||
      row.inning !== event.inning ||
      row.half !== event.half ||
      (identity.sourceEventId !== undefined && row.sourceEventId !== identity.sourceEventId)
    ) {
      conflicts.push(identity.eventId);
      continue;
    }
    const decision = runnerContextDecision(
      row,
      prior.kind === "plate_result" ? prior.plateResultEventId : null,
    );
    if (decision.status === "unresolved") {
      conflicts.push(identity.eventId);
      continue;
    }
    if (decision.status !== "matched" || decision.value.reason === prior.reason) continue;
    const next = decision.value;
    if (
      !Value.Check(RunnerStealRulingSchema, next.reason) &&
      decision.ruleId !== "runner_reason.text.advance_on_failed_double_steal"
    )
      continue;
    if (
      event.relayText !== row.relayText ||
      (prior.kind === "plate_result"
        ? prior.reason !== undefined
        : prior.reason !== "stolen_base" && prior.reason !== "caught_stealing")
    ) {
      conflicts.push(identity.eventId);
      continue;
    }
    replacements.push({ ...event, payload: { ...event.payload, context: next } });
  }
  return { replacements, conflicts };
}
