import { outcomePercent } from "./pitch-outcome-presentation";
import { SMALL_RATE_DENOMINATOR } from "./sample-rate";

const cellOrder = Array.from({ length: 25 }, (_, i) => Math.floor((24 - i) / 5) * 5 + (i % 5));
const heights = ["존 아래", "존 하단", "존 중단", "존 상단", "존 위"];
const sides = ["왼쪽 바깥", "왼쪽", "가운데", "오른쪽", "오른쪽 바깥"];

export function pitchLocationCellPosition(index: number) {
  return `${heights[Math.floor(index / 5)]} ${sides[index % 5]}`;
}

export interface LocationDisplayCell {
  value: number | null;
  pitches: number;
  numerator: number;
  denominator: number;
  unit: string;
}
interface LocationDisplayMetric {
  label: string;
  numeratorLabel: string;
  denominatorLabel: string;
}

export function PitchLocationGrid({
  cells,
  label,
  metric,
  selected,
  onSelect,
  maximum = 0.5,
  formatValue = outcomePercent,
  showCounts = false,
  colorScale = "standard",
}: {
  cells: readonly LocationDisplayCell[];
  label: string;
  metric: LocationDisplayMetric;
  selected: number | null;
  onSelect: (cell: number) => void;
  maximum?: number;
  formatValue?: (value: number | null) => string;
  showCounts?: boolean;
  colorScale?: "standard" | "heat";
}) {
  return (
    <div className="outcome-zone-grid" role="group" aria-label={label}>
      {cellOrder.map((index) => {
        const cell = cells[index];
        if (cell === undefined) return null;
        const small = cell.denominator < SMALL_RATE_DENOMINATOR;
        const rate = cell.value === null ? "계산할 표본 없음" : formatValue(cell.value);
        const counts = `${metric.numeratorLabel} ${cell.numerator.toLocaleString()} / ${metric.denominatorLabel} ${cell.denominator.toLocaleString()}`;
        const accessibleLabel = [
          `코스 ${index}`,
          `포수 시점 ${pitchLocationCellPosition(index)}`,
          `${metric.label} ${rate}`,
          counts,
          ...(small && cell.denominator > 0 ? ["소표본"] : []),
          `투구 ${cell.pitches.toLocaleString()}구`,
        ].join(", ");
        const strength = Math.min(1, (cell.value ?? 0) / maximum);
        const lightness = 95 - 60 * strength;
        const heatColor =
          strength <= 0.5
            ? `color-mix(in srgb, var(--batter-course-neutral) ${200 * strength}%, var(--batter-course-cool))`
            : `color-mix(in srgb, var(--batter-course-warm) ${200 * (strength - 0.5)}%, var(--batter-course-neutral))`;
        return (
          <button
            type="button"
            key={index}
            aria-label={accessibleLabel}
            aria-pressed={selected === index}
            title={`${formatValue(cell.value)} · ${cell.numerator}/${cell.denominator} ${cell.unit}${small && cell.denominator > 0 ? " · 소표본" : ""}`}
            className={small ? "small-sample" : undefined}
            onClick={() => onSelect(index)}
            style={
              small
                ? undefined
                : {
                    background: colorScale === "heat" ? heatColor : `hsl(164 40% ${lightness}%)`,
                    color: colorScale === "standard" && lightness < 36.5 ? "#fff" : "#000",
                  }
            }
          >
            <strong>{formatValue(cell.value)}</strong>
            <small>
              {showCounts
                ? `${cell.numerator.toLocaleString()}/${cell.denominator.toLocaleString()}`
                : `${cell.pitches.toLocaleString()}구`}
            </small>
            {small && (!showCounts || cell.denominator > 0) && (
              <span
                className="outcome-sample-dot"
                title={`분모 ${SMALL_RATE_DENOMINATOR}${cell.unit} 미만`}
              >
                ·
              </span>
            )}
          </button>
        );
      })}
      <div className="outcome-zone-outline" aria-hidden="true" />
    </div>
  );
}
