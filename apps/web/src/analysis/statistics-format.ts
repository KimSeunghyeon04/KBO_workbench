export const formatStatNumber = (value: number | null, digits = 3) =>
  value === null ? "—" : value.toFixed(digits);

export const formatStatPercent = (value: number | null) =>
  value === null ? "—" : `${(value * 100).toFixed(1)}%`;

const signedPercent = new Intl.NumberFormat("ko-KR", {
  style: "percent",
  signDisplay: "exceptZero",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export const formatRelativeBattingValue = (value: number | null) =>
  value === null ? "—" : signedPercent.format(value / 100);

export const relativeBattingValueNote = "상대 타격가치의 0%는 해당 연도 정규시즌 평균입니다.";
export const relativePitchingValueNote =
  "해당 연도 정규시즌 평균 0% · +10%는 평균보다 타격가치를 10% 낮게 허용했다는 뜻입니다.";
export const fipNote = "FIP는 KBO 시즌별 RE24 계수를 사용하며, 리그 평균을 ERA에 맞춥니다.";

export const formatInnings = (outs: number) =>
  `${Math.floor(outs / 3)}${outs % 3 === 0 ? "" : outs % 3 === 1 ? "⅓" : "⅔"}`;
