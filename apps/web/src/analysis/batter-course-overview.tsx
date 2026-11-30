import { useMemo, useState } from "react";
import type { BatterProfileResponse, PitchRateGroup } from "@kbo/contracts";
import { PitchLocationDensity } from "./pitch-location-density";
import { pitchLocationCellPosition, PitchLocationGrid } from "./pitch-location-grid";
import { PitchLocationEvidence } from "./pitch-location-panel";
import { outcomePercent } from "./pitch-outcome-presentation";
import { SMALL_RATE_DENOMINATOR } from "./sample-rate";
import "../styles/batter-course.css";

type CourseGroup = BatterProfileResponse["course"]["total"];
type Measure = readonly [value: number | null, numerator: number, denominator: number];
type Metric = {
  label: string;
  numeratorLabel: string;
  denominatorLabel: string;
  maximum: number;
  read: (course: CourseGroup, pitch: PitchRateGroup) => Measure;
  format: (value: number | null) => string;
};
const decimal = (value: number | null) =>
  value === null ? "—" : value.toFixed(3).replace(/^0\./, ".");
const quantity = (n: number) => n.toLocaleString();

const metrics = {
  avg: {
    label: "타율",
    numeratorLabel: "안타",
    denominatorLabel: "타수",
    maximum: 0.5,
    format: decimal,
    read: (g) => [g.avg, g.hits, g.ab],
  },
  babip: {
    label: "BABIP",
    numeratorLabel: "홈런 제외 안타",
    denominatorLabel: "인플레이",
    maximum: 0.5,
    format: decimal,
    read: (g) => [g.babip, g.babipHits, g.babipBalls],
  },
  foul: {
    label: "파울률",
    numeratorLabel: "파울",
    denominatorLabel: "스윙",
    maximum: 0.6,
    format: outcomePercent,
    read: (g, p) => [g.foulRate, g.fouls, p.swings],
  },
  slg: {
    label: "장타율",
    numeratorLabel: "총루타",
    denominatorLabel: "타수",
    maximum: 1,
    format: decimal,
    read: (g) => [g.slg, g.totalBases, g.ab],
  },
  iso: {
    label: "순장타율",
    numeratorLabel: "추가 루타",
    denominatorLabel: "타수",
    maximum: 0.5,
    format: decimal,
    read: (g) => [g.iso, g.extraBases, g.ab],
  },
  homeRun: {
    label: "홈런율",
    numeratorLabel: "홈런",
    denominatorLabel: "타수",
    maximum: 0.15,
    format: outcomePercent,
    read: (g) => [g.homeRunRate, g.homeRuns, g.ab],
  },
  swing: {
    label: "스윙률",
    numeratorLabel: "스윙",
    denominatorLabel: "투구",
    maximum: 1,
    format: outcomePercent,
    read: (_, p) => [p.swingRate, p.swings, p.pitches],
  },
  contact: {
    label: "컨택률",
    numeratorLabel: "컨택",
    denominatorLabel: "스윙",
    maximum: 1,
    format: outcomePercent,
    read: (g, p) => [g.contactRate, g.contacts, p.swings],
  },
} satisfies Record<string, Metric>;
type MetricKey = keyof typeof metrics;

const sections = [
  { id: "batted", label: "타구", metrics: ["avg", "babip", "foul"] },
  { id: "power", label: "장타율", metrics: ["slg", "iso", "homeRun"] },
  { id: "swing", label: "스윙률", metrics: ["swing"] },
  { id: "contact", label: "컨택률", metrics: ["contact"] },
] as const satisfies readonly { id: string; label: string; metrics: readonly MetricKey[] }[];
type Section = (typeof sections)[number];

function measureCaption(m: Metric, numerator: number, denominator: number) {
  return `${quantity(numerator)}${m.numeratorLabel} / ${quantity(denominator)}${m.denominatorLabel}`;
}

function summaryValues(section: Section, data: BatterProfileResponse) {
  const { course, total } = data;
  const card = (key: MetricKey) => {
    const m: Metric = metrics[key];
    const [value, numerator, denominator] = m.read(course.total, total);
    return {
      label: m.label,
      value: m.format(value),
      caption: measureCaption(m, numerator, denominator),
    };
  };
  const rate = (label: string, value: number | null, caption: string) => ({
    label,
    value: outcomePercent(value),
    caption,
  });
  const counts = (n: number, unit: string, d: number, denominator: string) =>
    `${quantity(n)}${unit} / ${quantity(d)}${denominator}`;
  switch (section.id) {
    case "batted":
      return [card("avg"), card("babip"), card("foul")];
    case "power":
      return [
        card("slg"),
        card("iso"),
        {
          label: "홈런 수",
          value: `${quantity(course.total.homeRuns)}개`,
          caption: `${card("homeRun").caption} · ${card("homeRun").value}`,
        },
      ];
    case "swing": {
      // Cell 12 is the center of the existing bottom-up 5 × 5 strike-zone grid.
      const middle = data.cells[12];
      return [
        rate(
          "존 안 스윙률",
          total.zoneSwingRate,
          counts(total.zoneSwings, "스윙", total.zonePitches, "구"),
        ),
        rate(
          "존 밖 스윙률",
          total.chaseRate,
          counts(total.outsideSwings, "스윙", total.outsidePitches, "구"),
        ),
        rate(
          "한가운데 스윙률",
          middle?.swingRate ?? null,
          counts(middle?.swings ?? 0, "스윙", middle?.pitches ?? 0, "구"),
        ),
      ];
    }
    case "contact":
      return [
        rate(
          "존 안 컨택률",
          course.zoneContactRate,
          counts(course.zoneContacts, "컨택", total.zoneSwings, "스윙"),
        ),
        rate(
          "존 밖 컨택률",
          course.outsideContactRate,
          counts(course.outsideContacts, "컨택", total.outsideSwings, "스윙"),
        ),
        rate(
          "CSW%",
          total.cswRate,
          `(루킹 ${quantity(total.calledStrikes)}구 + 헛스윙 ${quantity(total.whiffs)}구) / ${quantity(total.pitches)}구`,
        ),
      ];
  }
}

export function BatterCourseOverview({
  data,
  params,
  onChange,
  selectedCell,
  onSelectCell,
}: {
  data: BatterProfileResponse;
  params: URLSearchParams;
  onChange: (params: URLSearchParams) => void;
  selectedCell: number | null;
  onSelectCell: (cell: number | null) => void;
}) {
  const [evidencePage, setEvidencePage] = useState(0);
  const section = sections.find(({ id }) => id === params.get("courseAnalysis")) ?? sections[0];
  const metricKey =
    section.metrics.find((key) => key === params.get("courseMetric")) ?? section.metrics[0];
  const metric: Metric = metrics[metricKey];
  const pitch = data.query.pitchType === undefined ? "" : `${data.query.pitchType || "구종 미상"} `;
  const details = selectedCell === null ? undefined : data.course.cells[selectedCell];
  const points = useMemo(
    () =>
      selectedCell === null
        ? data.points
        : data.points.filter((point) => point.cell === selectedCell),
    [data.points, selectedCell],
  );
  const cells = data.cells.map((group, index) => {
    const course = data.course.cells[index];
    if (course === undefined) throw new Error("타자 코스 표본이 없습니다.");
    const [value, numerator, denominator] = metric.read(course, group);
    return { value, numerator, denominator, pitches: group.pitches, unit: metric.denominatorLabel };
  });
  const selected = selectedCell === null ? undefined : cells[selectedCell];
  function chooseCell(cell: number | null) {
    setEvidencePage(0);
    onSelectCell(cell);
  }
  function selectMetric(item: Section, key: MetricKey) {
    const next = new URLSearchParams(params);
    next.set("courseAnalysis", item.id);
    next.set("courseMetric", key);
    onChange(next);
  }
  return (
    <div className="batter-course">
      <div className="batter-course-choices" role="group" aria-label="분석 항목">
        <span aria-hidden="true">분석 항목</span>
        {sections.map((option) => (
          <button
            type="button"
            className="analysis-button"
            key={option.id}
            aria-pressed={section.id === option.id}
            onClick={() => selectMetric(option, option.metrics[0])}
          >
            {option.label}
          </button>
        ))}
      </div>
      <section className="batter-course-summary" aria-label="요약">
        <h2>요약</h2>
        {data.sampleSeasons !== undefined && data.sampleSeasons.length > 0 && (
          <p className="analysis-caption">수집 표본 {data.sampleSeasons.join(" · ")} 시즌</p>
        )}
        <dl>
          {summaryValues(section, data).map(({ label, value, caption }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                {value}
                <small>{caption}</small>
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <div className="batter-course-charts">
        <section className="panel batter-course-chart">
          <div className="analysis-panel-heading batter-course-heading">
            <h2>
              {pitch}코스별 {metric.label}
            </h2>
            {section.metrics.length > 1 && (
              <div className="batter-course-choices" role="group" aria-label="지도 세부 지표">
                {section.metrics.map((key) => (
                  <button
                    className="analysis-button"
                    type="button"
                    key={key}
                    aria-pressed={key === metricKey}
                    onClick={() => selectMetric(section, key)}
                  >
                    {metrics[key].label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <figure className="outcome-zone-figure batter-course-figure">
            <figcaption className="batter-course-viewpoint">포수 시점</figcaption>
            <PitchLocationGrid
              label="실제 코스 지도"
              metric={metric}
              cells={cells}
              selected={selectedCell}
              onSelect={(index) => chooseCell(index)}
              maximum={metric.maximum}
              formatValue={metric.format}
              showCounts
              colorScale="heat"
            />
            <div className="outcome-home-plate" aria-hidden="true" />
            <div className="outcome-zone-legend" aria-label={`${metric.label} 색상 범례`}>
              <span>{metric.format(0)}</span>
              <i aria-hidden="true" />
              <span>
                {metric.format(metric.maximum)}
                {metric.maximum < 1 || metricKey === "slg" ? "+" : ""}
              </span>
            </div>
            <p className="analysis-caption">
              {metric.numeratorLabel} ÷ {metric.denominatorLabel}
              {metricKey === "contact" ? " · 파울 포함" : ""} · 회색은 분모 {SMALL_RATE_DENOMINATOR}{" "}
              미만
              <br />
              가장자리 칸은 존 밖 전체
            </p>
          </figure>
          {selected && selectedCell !== null && (
            <div className="batter-course-selection" aria-label="선택 코스 요약">
              <div>
                <h3>{pitchLocationCellPosition(selectedCell)}</h3>
                <p>
                  <strong>{metric.format(selected.value)}</strong> ·{" "}
                  {measureCaption(metric, selected.numerator, selected.denominator)}
                </p>
                {section.id === "power" && details && (
                  <p>
                    {quantity(details.doubles)} 2루타 · {quantity(details.triples)} 3루타 ·{" "}
                    {quantity(details.homeRuns)} 홈런
                  </p>
                )}
                <p className="analysis-caption">선택 근거 {quantity(points.length)}구</p>
              </div>
              <button className="analysis-button" type="button" onClick={() => chooseCell(null)}>
                모든 코스
              </button>
            </div>
          )}
          <PitchLocationEvidence points={points} page={evidencePage} onPage={setEvidencePage} />
        </section>
        <PitchLocationDensity points={data.points} pitch={pitch} />
      </div>
    </div>
  );
}
