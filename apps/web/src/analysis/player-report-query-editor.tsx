import { useEffect, useRef, useState } from "react";
import { parseAnalysisSample } from "@kbo/contracts";
import "../styles/player-report-query.css";

export function PlayerReportQueryEditor({
  sample,
  season,
  onApply,
}: {
  sample: string | undefined;
  season: number;
  onApply: (sample: string) => void;
}) {
  const condition = sample === "career" ? undefined : sample;
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const toggle = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (open) field.current?.focus();
  }, [open]);
  function close() {
    setOpen(false);
    toggle.current?.focus();
  }
  return (
    <>
      <button
        ref={toggle}
        className="analysis-button"
        type="button"
        aria-expanded={open}
        aria-controls="player-report-query"
        onClick={() => {
          if (open) {
            close();
            return;
          }
          setText(condition ?? `season = ${season}`);
          setError("");
          setOpen(true);
        }}
      >
        상세 쿼리
      </button>
      {condition !== undefined && (
        <code className="player-report-applied-query" aria-label="적용된 조건식">
          {condition}
        </code>
      )}
      <form
        className="panel player-report-query"
        id="player-report-query"
        hidden={!open}
        onSubmit={(event) => {
          event.preventDefault();
          const value = text.trim();
          try {
            parseAnalysisSample(text);
          } catch (reason) {
            setError(reason instanceof Error ? reason.message : "조건식을 확인하세요.");
            return;
          }
          onApply(value);
          close();
        }}
      >
        <label htmlFor="player-report-condition">시즌·기간 조건식</label>
        <textarea
          ref={field}
          id="player-report-condition"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setError("");
          }}
          maxLength={400}
          rows={4}
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={
            error ? "player-report-syntax player-report-query-error" : "player-report-syntax"
          }
        />
        <p id="player-report-syntax" className="analysis-caption">
          <code>season =, IN</code> · <code>date =, &gt;, &gt;=, &lt;, &lt;=</code> ·{" "}
          <code>AND, OR, ( )</code> · <code>YYYY-MM-DD</code>
        </p>
        {error && (
          <p id="player-report-query-error" role="alert">
            {error}
          </p>
        )}
        <div className="player-report-query-actions">
          <button className="analysis-button" type="button" onClick={close}>
            취소
          </button>
          <button className="analysis-button" type="submit">
            쿼리 적용
          </button>
        </div>
      </form>
    </>
  );
}
