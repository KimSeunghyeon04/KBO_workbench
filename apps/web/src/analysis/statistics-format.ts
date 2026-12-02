export const formatStatNumber = (value: number | null, digits = 3) =>
  value === null ? "—" : value.toFixed(digits);

export const formatStatPercent = (value: number | null) =>
  value === null ? "—" : `${(value * 100).toFixed(1)}%`;

const signedSigma = new Intl.NumberFormat("ko-KR", {
  signDisplay: "exceptZero",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export const formatRelativeValue = (value: number | null) =>
  value === null ? "—" : `${signedSigma.format(value)}σ`;

export const relativeValueNote = "0σ는 같은 시즌 정규시즌 리그 평균입니다. 높을수록 좋습니다.";
export const fipNote = "FIP는 KBO 시즌별 RE24 계수를 사용하며, 리그 평균을 ERA에 맞춥니다.";

export const formatInnings = (outs: number) =>
  `${Math.floor(outs / 3)}${outs % 3 === 0 ? "" : outs % 3 === 1 ? "⅓" : "⅔"}`;
