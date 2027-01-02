-- Milestone 0: Ensure all completed trips have deal_stage = 'Booked/Won'
-- NOTE: Created for manual review and execution in Supabase SQL Editor.

-- 1. Backfill existing completed trips (e.g. DDSMV-26-167, 145, 172, 118)
UPDATE public.workspace_trips
SET
  deal_stage = 'Booked/Won',
  updated_at = now()
WHERE trip_status = 'Complete'
  AND deal_stage <> 'Booked/Won';

-- 2. Update nightly promote_due_trips_to_in_travel() Pass 2 so ended trips
--    move deal_stage -> 'Booked/Won' alongside trip_status -> 'Complete'
CREATE OR REPLACE FUNCTION public.promote_due_trips_to_in_travel()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_today_ist DATE := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_promoted RECORD;
  v_completed RECORD;
  v_count INTEGER := 0;
  v_completed_count INTEGER := 0;
  v_refs TEXT[] := ARRAY[]::TEXT[];
  v_completed_refs TEXT[] := ARRAY[]::TEXT[];
BEGIN
  -- Pass 1: Booked/Won -> In Travel when start_date <= today (IST)
  FOR v_promoted IN
    UPDATE public.workspace_trips
    SET
      deal_stage = 'In Travel',
      trip_status = CASE WHEN trip_status = 'Complete' THEN trip_status ELSE 'In Progress' END,
      updated_at = now()
    WHERE deal_stage = 'Booked/Won'
      AND is_archived = false
      AND trip_status <> 'Complete'
      AND start_date IS NOT NULL
      AND start_date <= v_today_ist
    RETURNING id, deal_reference_id, start_date
  LOOP
    v_count := v_count + 1;
    v_refs := array_append(v_refs, v_promoted.deal_reference_id);

    INSERT INTO public.workspace_trip_events (
      trip_id,
      actor_id,
      actor_name,
      event_type,
      previous_state,
      new_state,
      reason_code,
      comment
    )
    VALUES (
      v_promoted.id,
      NULL,
      'System Automation',
      'STAGE_CHANGED',
      jsonb_build_object('deal_stage', 'Booked/Won'),
      jsonb_build_object('deal_stage', 'In Travel', 'start_date', v_promoted.start_date, 'evaluated_date_ist', v_today_ist),
      'AUTO_PROMOTION_IST',
      'Automatically promoted to In Travel / Active on start date (' || v_promoted.start_date::text || ' IST)'
    );
  END LOOP;

  -- Pass 2: In Travel / Booked/Won -> Complete + Booked/Won when end_date < today (IST)
  FOR v_completed IN
    UPDATE public.workspace_trips
    SET
      deal_stage = 'Booked/Won',
      trip_status = 'Complete',
      updated_at = now()
    WHERE deal_stage IN ('In Travel', 'Booked/Won')
      AND is_archived = false
      AND (trip_status <> 'Complete' OR deal_stage <> 'Booked/Won')
      AND end_date IS NOT NULL
      AND end_date < v_today_ist
    RETURNING id, deal_reference_id, deal_stage, trip_status, end_date
  LOOP
    v_completed_count := v_completed_count + 1;
    v_completed_refs := array_append(v_completed_refs, v_completed.deal_reference_id);

    INSERT INTO public.workspace_trip_events (
      trip_id,
      actor_id,
      actor_name,
      event_type,
      previous_state,
      new_state,
      reason_code,
      comment
    )
    VALUES (
      v_completed.id,
      NULL,
      'System Automation',
      'STAGE_CHANGED',
      jsonb_build_object('deal_stage', 'In Travel', 'trip_status', 'In Progress'),
      jsonb_build_object('deal_stage', 'Booked/Won', 'trip_status', 'Complete', 'end_date', v_completed.end_date, 'evaluated_date_ist', v_today_ist),
      'AUTO_COMPLETION_IST',
      'Automatically marked Complete (deal_stage Booked/Won) after return date (' || v_completed.end_date::text || ' IST)'
    );
  END LOOP;

  RETURN jsonb_build_object(
    'promoted_count', v_count,
    'promoted_refs', to_jsonb(v_refs),
    'completed_count', v_completed_count,
    'completed_refs', to_jsonb(v_completed_refs),
    'evaluated_date_ist', v_today_ist
  );
END;
$$;
