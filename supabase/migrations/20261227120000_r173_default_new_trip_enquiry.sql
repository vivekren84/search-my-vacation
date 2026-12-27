-- Default all newly created and cloned trips to deal_stage = 'Enquiry' (1. Enquiries & Discovery)

BEGIN;

CREATE OR REPLACE FUNCTION public.create_journey_with_optional_customer(
  p_customer_id UUID DEFAULT NULL,
  p_primary_name TEXT DEFAULT NULL,
  p_primary_mobile TEXT DEFAULT NULL,
  p_primary_email TEXT DEFAULT NULL,
  p_deal_channel TEXT DEFAULT 'DIRECT',
  p_trip_scope TEXT DEFAULT 'Domestic',
  p_destination TEXT DEFAULT '',
  p_travel_year INTEGER DEFAULT EXTRACT(YEAR FROM now())::INTEGER,
  p_travel_month TEXT DEFAULT NULL,
  p_start_date DATE DEFAULT NULL,
  p_end_date DATE DEFAULT NULL,
  p_duration_label TEXT DEFAULT NULL,
  p_nights INTEGER DEFAULT 0,
  p_travel_party_type TEXT DEFAULT 'Family',
  p_pax_adults INTEGER DEFAULT 1,
  p_pax_children INTEGER DEFAULT 0,
  p_lead_source TEXT DEFAULT NULL,
  p_lead_owner_id UUID DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_actor_id UUID DEFAULT NULL,
  p_actor_name TEXT DEFAULT NULL,
  p_quote_price NUMERIC DEFAULT 0,
  p_actual_cost NUMERIC DEFAULT 0,
  p_pre_tax_amount NUMERIC DEFAULT 0,
  p_gst_amount NUMERIC DEFAULT 0,
  p_profit NUMERIC DEFAULT 0,
  p_cloned_from_trip_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_customer_id UUID := p_customer_id;
  v_norm_mobile TEXT;
  v_digits TEXT;
  v_existing_cust RECORD;
  v_trip RECORD;
  v_channel TEXT := CASE WHEN upper(COALESCE(p_deal_channel, 'DIRECT')) = 'VENDOR' THEN 'VENDOR' ELSE 'DIRECT' END;
  v_scope TEXT := CASE WHEN initcap(COALESCE(p_trip_scope, 'Domestic')) = 'International' THEN 'International' ELSE 'Domestic' END;
BEGIN
  IF NULLIF(trim(COALESCE(p_destination, '')), '') IS NULL THEN
    RAISE EXCEPTION 'DESTINATION_REQUIRED: Destination is required.';
  END IF;

  IF v_customer_id IS NULL THEN
    IF NULLIF(trim(COALESCE(p_primary_name, '')), '') IS NULL THEN
      RAISE EXCEPTION 'CUSTOMER_NAME_REQUIRED: Customer name is required when creating a new customer.';
    END IF;

    IF NULLIF(trim(COALESCE(p_primary_mobile, '')), '') IS NOT NULL THEN
      v_digits := regexp_replace(trim(p_primary_mobile), '[^0-9+]', '', 'g');
      IF v_digits ~ '^[0-9]{10}$' THEN
        v_norm_mobile := '+91' || v_digits;
      ELSIF v_digits ~ '^91[0-9]{10}$' THEN
        v_norm_mobile := '+' || v_digits;
      ELSIF v_digits ~ '^\+[0-9]{8,15}$' THEN
        v_norm_mobile := v_digits;
      ELSE
        v_norm_mobile := trim(p_primary_mobile);
      END IF;

      SELECT id, customer_code, primary_name
      INTO v_existing_cust
      FROM public.workspace_customers
      WHERE primary_mobile = v_norm_mobile
      LIMIT 1;

      IF FOUND THEN
        RAISE EXCEPTION 'DUPLICATE_CUSTOMER:%:%:%', v_existing_cust.id, v_existing_cust.customer_code, v_existing_cust.primary_name;
      END IF;
    END IF;

    INSERT INTO public.workspace_customers (
      primary_name,
      primary_mobile,
      primary_email,
      created_by_user_id
    )
    VALUES (
      trim(p_primary_name),
      v_norm_mobile,
      NULLIF(trim(COALESCE(p_primary_email, '')), ''),
      p_actor_id
    )
    RETURNING id INTO v_customer_id;
  END IF;

  INSERT INTO public.workspace_trips (
    customer_id,
    deal_channel,
    trip_scope,
    destination,
    travel_year,
    travel_month,
    start_date,
    end_date,
    duration_label,
    nights,
    travel_party_type,
    pax_adults,
    pax_children,
    lead_source,
    lead_owner_id,
    notes,
    deal_stage,
    payment_status,
    trip_status,
    quote_price,
    actual_cost,
    pre_tax_amount,
    gst_amount,
    profit,
    cloned_from_trip_id
  )
  VALUES (
    v_customer_id,
    v_channel,
    v_scope,
    trim(p_destination),
    COALESCE(p_travel_year, EXTRACT(YEAR FROM COALESCE(p_start_date, now()))::INTEGER),
    NULLIF(trim(COALESCE(p_travel_month, '')), ''),
    p_start_date,
    p_end_date,
    NULLIF(trim(COALESCE(p_duration_label, '')), ''),
    COALESCE(p_nights, 0),
    COALESCE(NULLIF(trim(COALESCE(p_travel_party_type, '')), ''), 'Family'),
    GREATEST(1, COALESCE(p_pax_adults, 1)),
    GREATEST(0, COALESCE(p_pax_children, 0)),
    NULLIF(trim(COALESCE(p_lead_source, '')), ''),
    p_lead_owner_id,
    NULLIF(trim(COALESCE(p_notes, '')), ''),
    'Enquiry',
    'To Start',
    'To Start',
    COALESCE(p_quote_price, 0),
    COALESCE(p_actual_cost, 0),
    COALESCE(p_pre_tax_amount, 0),
    COALESCE(p_gst_amount, 0),
    COALESCE(p_profit, 0),
    p_cloned_from_trip_id
  )
  RETURNING * INTO v_trip;

  INSERT INTO public.workspace_trip_events (
    trip_id,
    actor_id,
    actor_name,
    event_type,
    new_state,
    comment
  )
  VALUES (
    v_trip.id,
    p_actor_id,
    COALESCE(NULLIF(trim(COALESCE(p_actor_name, '')), ''), 'Portal Staff'),
    CASE WHEN p_cloned_from_trip_id IS NOT NULL THEN 'CLONED' ELSE 'JOURNEY_CREATED' END,
    jsonb_build_object(
      'deal_reference_id', v_trip.deal_reference_id,
      'destination', v_trip.destination,
      'deal_stage', v_trip.deal_stage,
      'trip_scope', v_trip.trip_scope
    ),
    CASE
      WHEN p_cloned_from_trip_id IS NOT NULL THEN 'Journey cloned into ' || v_trip.deal_reference_id || ' (fresh quote required)'
      ELSE 'Journey initiated as ' || v_trip.deal_reference_id
    END
  );

  RETURN jsonb_build_object(
    'trip_id', v_trip.id,
    'deal_reference_id', v_trip.deal_reference_id,
    'customer_id', v_customer_id
  );
END;
$$;

COMMIT;
