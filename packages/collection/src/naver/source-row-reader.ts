import { canonicalStringify, type StagingRelayEvent } from "@kbo/contracts";
import type { RawGameBundle } from "../types.js";
import type { CanonicalNaverRow } from "./model.js";
import { decodeRelayRows } from "./source-pipeline.js";
import { isRecord, record } from "./source-values.js";

// Provider sequence numbers can repeat. Only the immutable endpoint/block/row locates the evidence.
export function sourceRowReader(bundle: RawGameBundle) {
  const blocks = new Map<string, ReadonlyMap<number, CanonicalNaverRow>>();
  return (identity: Extract<StagingRelayEvent["identity"], { kind: "source" }>) => {
    const blockKey = canonicalStringify([identity.endpoint, identity.blockIndex]);
    let rows = blocks.get(blockKey);
    if (!rows) {
      let envelope = record(bundle.payloads[identity.endpoint]);
      if (envelope.result !== undefined) envelope = record(envelope.result);
      if (envelope.textRelayData !== undefined) envelope = record(envelope.textRelayData);
      const rawBlocks = envelope.textRelays;
      const block: unknown = Array.isArray(rawBlocks) ? rawBlocks[identity.blockIndex] : undefined;
      if (!isRecord(block)) return;
      rows = new Map(
        decodeRelayRows([
          {
            endpoint: identity.endpoint,
            endpointBlockIndex: identity.blockIndex,
            sourceBlockIndex: identity.blockIndex,
            block,
          },
        ]).map((row) => [row.rawIndex, row]),
      );
      blocks.set(blockKey, rows);
    }
    return rows.get(identity.eventIndex);
  };
}
