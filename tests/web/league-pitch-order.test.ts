// @vitest-environment jsdom
import { createElement } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { pitchOutcomeScope } from "@kbo/contracts";
import { analyzePitchCountFlow, analyzePitchLocation } from "@kbo/game-core";
import {
  LeaguePitchOrderContext,
  createLeaguePitchOrder,
} from "../../apps/web/src/analysis/league-pitch-order.js";
import { PitchOutcomeQuickFilters } from "../../apps/web/src/analysis/pitch-outcome-quick-filters.js";
import { PitchOutcomeBreakdown } from "../../apps/web/src/analysis/pitch-rate-table.js";
import { PitchArsenalPanel } from "../../apps/web/src/analysis/pitch-arsenal-panel.js";
import { countFlowRow, outcomeRow } from "../helpers/pitch-outcomes.js";

afterEach(cleanup);
const leagueOrder = createLeaguePitchOrder(["직구", "커브", "슬라이더"]);
const query = { season: 2024 };
const scope = pitchOutcomeScope(query);
const hash = "a".repeat(64);

it("puts the same league-first order in the dropdown and the default reaction table", () => {
  const labels = ["슬라이더", null, "직구", "커브"] as const;
  const rows = labels.map((pitchType, index) => outcomeRow({ pitchType, pitchId: String(index) }));
  const data = analyzePitchLocation(query, "hp1", scope, hash, rows, []);
  render(
    createElement(
      LeaguePitchOrderContext.Provider,
      { value: leagueOrder },
      createElement(PitchOutcomeQuickFilters, {
        params: new URLSearchParams(),
        batterCourse: { pitchTypes: labels, switchHitter: false },
        onChange: () => {},
      }),
      createElement(PitchOutcomeBreakdown, { data }),
    ),
  );
  expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
    "전체 구종",
    "직구",
    "커브",
    "슬라이더",
    "구종 미상",
  ]);
  const table = screen.getByRole("table", { name: "구종별 반응" });
  expect(
    within(table)
      .getAllByRole("rowheader")
      .map((h) => h.textContent),
  ).toEqual(["직구", "커브", "슬라이더", "구종 미상"]);
});

it("uses league order for count labels while keeping the measured count shares", () => {
  const rows = ["슬라이더", "슬라이더", "슬라이더", "직구"].map((pitchType, index) =>
    countFlowRow({ pitchType, pitchId: String(index), stance: "L" }),
  );
  const { groups } = analyzePitchCountFlow(query, "hp1", scope, hash, rows);
  render(
    createElement(
      LeaguePitchOrderContext.Provider,
      { value: leagueOrder },
      createElement(PitchArsenalPanel, { groups, onSelect: () => {} }),
    ),
  );
  const left = screen.getByRole("figure", { name: "좌타자 상대" });
  const pie = within(left).getByRole("button", { name: "좌타자 상대 0볼 0스트라이크 구종 비중" });
  const wedges = pie.querySelectorAll("path[data-pitch-index]");
  expect(wedges[0]?.getAttribute("d")).toContain("A21 21 0 0 1");
  expect(wedges[1]?.getAttribute("d")).toContain("A21 21 0 1 1");
  fireEvent.click(pie);
  expect(
    within(left)
      .getAllByRole("button", { name: /^(직구|슬라이더) .*%$/ })
      .map((button) => button.getAttribute("aria-label")),
  ).toEqual(["직구 25.0%", "슬라이더 75.0%"]);
});
