-- A runner can receive an official stealing decision on the same play as a PA.
-- The two columns already participate in the immutable projection hash.
ALTER TABLE workbench.relay_runner_advances
  DROP CONSTRAINT relay_runner_advances_check,
  ADD CONSTRAINT relay_runner_advances_context_check CHECK (
    (runner_context_kind = 'plate_result' AND plate_result_event_id IS NOT NULL
      AND (runner_reason IS NULL OR runner_reason IN ('stolen_base','caught_stealing','defensive_indifference')))
    OR (runner_context_kind = 'independent' AND plate_result_event_id IS NULL AND runner_reason IS NOT NULL)
  );
