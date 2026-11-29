import { createContext, useContext } from "react";
import { compareCanonicalStrings } from "@kbo/contracts";

export type PitchName = string | null;

export function createLeaguePitchOrder(types: readonly string[]) {
  const rank = new Map(types.map((type, index) => [type, index]));
  const normalize = (type: PitchName) =>
    type === "" || type === "구종 미상" || type === "미귀속" ? null : type;
  const compare = (a: PitchName, b: PitchName): number => {
    const left = normalize(a),
      right = normalize(b);
    if (left === right) return 0;
    if (left === null) return 1;
    if (right === null) return -1;
    return (
      (rank.get(left) ?? types.length) - (rank.get(right) ?? types.length) ||
      compareCanonicalStrings(left, right)
    );
  };
  const sort = <T>(items: readonly T[], pitch: (item: T) => PitchName): T[] =>
    [...items].sort((a, b) => compare(pitch(a), pitch(b)));
  return { compare, sort };
}

export const LeaguePitchOrderContext = createContext(createLeaguePitchOrder([]));
export function useLeaguePitchOrder() {
  return useContext(LeaguePitchOrderContext);
}
