import { useEffect, useMemo, useRef } from "react";
import type { PitchLocationPoint } from "@kbo/contracts";

const gridSize = 112;
const imageSize = 392;
const densityBands = [
  { level: 0.86, color: [200, 73, 67] },
  { level: 0.72, color: [234, 161, 154] },
  { level: 0.55, color: [251, 230, 228] },
  { level: 0.38, color: [231, 237, 247] },
  { level: 0.22, color: [199, 213, 234] },
  { level: 0.1, color: [162, 184, 217] },
  { level: 0.035, color: [127, 157, 201] },
] as const;

function blurDensity(input: Float64Array, sigma: number, vertical: boolean) {
  const radius = Math.ceil(3 * sigma);
  const weights = Array.from({ length: radius * 2 + 1 }, (_, index) =>
    Math.exp(-0.5 * ((index - radius) / sigma) ** 2),
  );
  const output = new Float64Array(input.length);
  for (let y = 0; y < gridSize; y++) {
    for (let x = 0; x < gridSize; x++) {
      const axis = vertical ? y : x;
      let value = 0;
      for (
        let offset = Math.max(-radius, -axis);
        offset <= Math.min(radius, gridSize - 1 - axis);
        offset++
      ) {
        const point = vertical ? (y + offset) * gridSize + x : y * gridSize + x + offset;
        value += (input[point] ?? 0) * (weights[offset + radius] ?? 0);
      }
      output[y * gridSize + x] = value;
    }
  }
  return output;
}

function renderDensity(
  context: CanvasRenderingContext2D,
  points: readonly PitchLocationPoint[],
  extent: number,
) {
  const grid = new Float64Array(gridSize ** 2);
  const scale = (gridSize - 1) / (2 * extent);
  for (const { normalizedX, normalizedZ } of points) {
    const x = Math.round((normalizedX + extent) * scale);
    const y = Math.round((extent - normalizedZ) * scale);
    const index = y * gridSize + x;
    grid[index] = (grid[index] ?? 0) + 1;
  }
  // A Gaussian kernel in zone-relative coordinates gives a smooth surface from the same tracked
  // pitches as the grid. The filled bands express density relative to the peak of this view.
  const sigma = Math.max(1.1, 0.19 * scale);
  const density = blurDensity(blurDensity(grid, sigma, false), sigma, true);
  const peak = Math.max(...density);
  const image = context.createImageData(imageSize, imageSize);
  if (peak === 0) {
    context.putImageData(image, 0, 0);
    return;
  }
  for (let py = 0; py < imageSize; py++) {
    const y = (py * (gridSize - 1)) / (imageSize - 1);
    const y0 = Math.min(gridSize - 2, Math.floor(y));
    for (let px = 0; px < imageSize; px++) {
      const x = (px * (gridSize - 1)) / (imageSize - 1);
      const x0 = Math.min(gridSize - 2, Math.floor(x));
      const dx = x - x0,
        dy = y - y0;
      const i = y0 * gridSize + x0;
      const top = (density[i] ?? 0) * (1 - dx) + (density[i + 1] ?? 0) * dx;
      const bottom =
        (density[i + gridSize] ?? 0) * (1 - dx) + (density[i + gridSize + 1] ?? 0) * dx;
      const relative = (top * (1 - dy) + bottom * dy) / peak;
      const band = densityBands.find(({ level }) => relative >= level);
      if (band !== undefined) {
        const pixel = (py * imageSize + px) * 4;
        image.data[pixel] = band.color[0];
        image.data[pixel + 1] = band.color[1];
        image.data[pixel + 2] = band.color[2];
        image.data[pixel + 3] = 255;
      }
    }
  }
  context.putImageData(image, 0, 0);
}

export function PitchLocationDensity({
  points,
  pitch,
}: {
  points: readonly PitchLocationPoint[];
  pitch: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const extent = useMemo(
    () =>
      points.reduce(
        (size, point) =>
          Math.max(size, Math.abs(point.normalizedX) + 0.5, Math.abs(point.normalizedZ) + 0.5),
        2.15,
      ),
    [points],
  );
  useEffect(() => {
    if (typeof CanvasRenderingContext2D === "undefined") return;
    const context = canvas.current?.getContext("2d");
    if (context) renderDensity(context, points, extent);
  }, [points, extent]);
  const zoneSize = `${100 / extent}%`;
  return (
    <section className="panel batter-course-chart">
      <div className="analysis-panel-heading batter-course-heading">
        <h2>{pitch}투구 위치 분포</h2>
        <span className="batter-course-count">{points.length.toLocaleString()}구</span>
      </div>
      <figure className="batter-course-density">
        <figcaption className="batter-course-viewpoint">포수 시점</figcaption>
        <div className="batter-density-plot">
          <canvas
            ref={canvas}
            width={imageSize}
            height={imageSize}
            role="img"
            aria-label="포수 시점 투구 위치 밀도 등고선"
          />
          <span
            className="batter-density-zone"
            aria-hidden="true"
            style={{ width: zoneSize, height: zoneSize }}
          />
          {points.length === 0 && <p>위치가 확인된 투구가 없습니다.</p>}
        </div>
        <div className="outcome-home-plate" aria-hidden="true" />
        <div
          className="outcome-zone-legend batter-density-legend"
          aria-label="선택 조건 내 상대 밀도"
        >
          <span>낮은 밀도</span>
          <i aria-hidden="true" />
          <span>높은 밀도</span>
        </div>
      </figure>
    </section>
  );
}
