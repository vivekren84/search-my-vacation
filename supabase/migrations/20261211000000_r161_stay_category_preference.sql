-- Release 1.6.1 (R161-01): Default Stay / Hotel Category Preference
ALTER TABLE public.customer_family_preferences
  ADD COLUMN IF NOT EXISTS preferred_stay_category text NOT NULL DEFAULT '4-Star Premier'
  CHECK (
    preferred_stay_category IN (
      'Budget / Value Stays',
      '3-Star Comfort',
      '4-Star Premier',
      '5-Star Signature',
      'Boutique / Heritage Retreats'
    )
  );
