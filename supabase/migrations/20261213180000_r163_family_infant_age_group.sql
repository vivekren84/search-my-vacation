-- Release 1.6.3 (R163-07): Allow 'Infant' in customer_family_members.age_group
ALTER TABLE public.customer_family_members
  DROP CONSTRAINT IF EXISTS customer_family_members_age_group_check;

ALTER TABLE public.customer_family_members
  ADD CONSTRAINT customer_family_members_age_group_check
  CHECK (age_group IN ('Adult', 'Child', 'Infant', 'Senior'));
