import { Type, type Static } from "@sinclair/typebox";
import {
  AnalysisScopeQuerySchema,
  InvalidAnalysisScopeError,
  resolveAnalysisScope,
  type AnalysisScopeQuery,
} from "./analysis-scope.js";
import { isCalendarDate } from "./calendar-date.js";

export const AnalysisSampleSchema = Type.String({ minLength: 1, maxLength: 400 });
export const AnalysisSampleScopeQuerySchema = Type.Object(
  { ...AnalysisScopeQuerySchema.properties, sample: Type.Optional(AnalysisSampleSchema) },
  { additionalProperties: false },
);
export type AnalysisSample = Static<typeof AnalysisSampleSchema>;

type DateOperator = "=" | "<" | "<=" | ">" | ">=";
export type AnalysisSampleCondition =
  | { kind: "season"; years: number[] }
  | { kind: "date"; operator: DateOperator; date: string }
  | { kind: "and" | "or"; terms: AnalysisSampleCondition[] };

function isDateOperator(value: string | undefined): value is DateOperator {
  return value === "=" || value === "<" || value === "<=" || value === ">" || value === ">=";
}

export function parseAnalysisSample(text: string): AnalysisSampleCondition {
  if (text.length > 400)
    throw new InvalidAnalysisScopeError("조건식은 400자까지 입력할 수 있습니다.");
  const tokens = [...text.matchAll(/\s+|\d{4}-\d{2}-\d{2}|\d+|[A-Z_][A-Z_0-9]*|>=|<=|[\s\S]/gi)]
    .filter((match) => !/^\s+$/.test(match[0]))
    .map((match) => ({ value: match[0].toUpperCase(), offset: match.index }));
  let next = 0;
  const peek = () => tokens[next]?.value;
  function error(message: string): never {
    const prefix = text.slice(0, tokens[next]?.offset ?? text.length).split("\n");
    throw new InvalidAnalysisScopeError(
      `${prefix.length}행 ${(prefix.at(-1)?.length ?? 0) + 1}열 · ${message}`,
    );
  }
  function take(value: string) {
    if (peek() !== value) return false;
    next++;
    return true;
  }
  function requireToken(value: string) {
    if (!take(value)) error(`‘${value}’가 필요합니다.`);
  }
  function seasonValue() {
    const text = peek();
    const year = Number(text);
    if (text === undefined || !/^\d{4}$/.test(text) || year < 1982 || year > 2200)
      error("시즌은 1982~2200 사이의 네 자리 연도로 입력하세요.");
    next++;
    return year;
  }
  function primary(): AnalysisSampleCondition {
    if (take("(")) {
      const nested = expression("or", conjunction);
      requireToken(")");
      return nested;
    }
    if (take("SEASON")) {
      if (!take("IN")) {
        requireToken("=");
        return { kind: "season", years: [seasonValue()] };
      }
      requireToken("(");
      const years = [seasonValue()];
      while (take(",")) years.push(seasonValue());
      requireToken(")");
      return { kind: "season", years: [...new Set(years)].sort((a, b) => a - b) };
    }
    if (take("DATE")) {
      const operator = peek();
      if (!isDateOperator(operator)) error("날짜 비교 연산자를 입력하세요.");
      next++;
      const date = peek();
      if (date === undefined || !isCalendarDate(date))
        error("날짜는 YYYY-MM-DD 형식으로 입력하세요.");
      next++;
      return { kind: "date", operator, date };
    }
    return error("season 또는 date 조건이 필요합니다.");
  }
  function expression(
    kind: "and" | "or",
    term: () => AnalysisSampleCondition,
  ): AnalysisSampleCondition {
    const first = term();
    const terms = [first];
    while (take(kind.toUpperCase())) terms.push(term());
    return terms.length === 1 ? first : { kind, terms };
  }
  const conjunction = () => expression("and", primary);
  const result = expression("or", conjunction);
  if (next !== tokens.length) error("AND, OR 또는 조건식의 끝이 필요합니다.");
  return result;
}

export function resolveAnalysisSampleScope(
  query: AnalysisScopeQuery & { sample?: AnalysisSample },
) {
  const { sample, ...base } = query;
  if (sample === "career") {
    const { dateFrom, dateTo, ...anchor } = base;
    const scope = resolveAnalysisScope(anchor);
    if ([dateFrom, dateTo].some((date) => date !== undefined && !isCalendarDate(date)))
      throw new InvalidAnalysisScopeError("기간의 날짜가 올바르지 않습니다.");
    if (dateFrom !== undefined && dateTo !== undefined && dateFrom > dateTo)
      throw new InvalidAnalysisScopeError("시작일은 종료일보다 늦을 수 없습니다.");
    return { ...scope, dateFrom: dateFrom ?? null, dateTo: dateTo ?? null, sample };
  }
  const scope = resolveAnalysisScope(base);
  if (sample === undefined) return scope;
  if (scope.dateFrom !== null || scope.dateTo !== null)
    throw new InvalidAnalysisScopeError("상세 쿼리의 기간은 상세 조건식에서 지정하세요.");
  parseAnalysisSample(sample);
  return { ...scope, sample };
}
