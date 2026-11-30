export function isPitchOutcomeComparison(params: URLSearchParams): boolean {
  const view = params.get("outcomeView");
  if (view === "period") return true;
  if (
    view === "overview" ||
    view === "count-response" ||
    view === "arsenal" ||
    view === "terminal" ||
    view === "sample"
  )
    return false;
  const cell = Number(params.get("locationCell")?.trim() || Number.NaN);
  return params.get("periodCompare") === "1" && !(Number.isInteger(cell) && cell >= 0 && cell < 25);
}

export function playerReportSample(
  params: URLSearchParams,
  mode: "aggregate" | "games",
): string | undefined {
  const sample = params.get("sample");
  if (sample !== null && (mode === "aggregate" || sample === "career")) return sample;
  return params.has("season") ? undefined : "career";
}

export function changePlayerReportSample(params: URLSearchParams, sample?: string) {
  const next = new URLSearchParams(params);
  for (const key of ["sample", "dateFrom", "dateTo", "locationCell"]) next.delete(key);
  if (sample !== undefined) next.set("sample", sample);
  return next;
}
