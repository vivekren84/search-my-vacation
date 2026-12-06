-- Release 1.6 Milestone 2: Wishlist, Named Family Roster & Collaborative Family Decision Board
-- ACCT-02, ACCT-03, PO-04, plus Named Family Roster (extending ACCT-01)

CREATE TABLE IF NOT EXISTS public.customer_wishlists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.customer_accounts(id) ON DELETE CASCADE,
  destination_slug text NOT NULL,
  destination_name text NOT NULL,
  region_label text NOT NULL DEFAULT '',
  image_url text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (customer_id, destination_slug)
);

CREATE INDEX IF NOT EXISTS idx_customer_wishlists_customer
  ON public.customer_wishlists (customer_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.customer_family_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.customer_accounts(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  relation text NOT NULL DEFAULT 'Family',
  age_group text NOT NULL DEFAULT 'Adult' CHECK (age_group IN ('Adult', 'Child', 'Senior')),
  is_primary_self boolean NOT NULL DEFAULT false,
  dietary_notes text NOT NULL DEFAULT '',
  accessibility_notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customer_family_members_customer
  ON public.customer_family_members (customer_id, is_primary_self DESC, created_at ASC);

CREATE TABLE IF NOT EXISTS public.family_decision_boards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.customer_accounts(id) ON DELETE CASCADE,
  share_token text NOT NULL UNIQUE,
  title text NOT NULL,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  selected_member_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_family_decision_boards_customer
  ON public.family_decision_boards (customer_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.family_board_votes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  board_id uuid NOT NULL REFERENCES public.family_decision_boards(id) ON DELETE CASCADE,
  destination_slug text NOT NULL,
  voter_name text NOT NULL,
  voter_session_key text NOT NULL,
  reaction text NOT NULL DEFAULT 'love' CHECK (reaction IN ('love', 'maybe')),
  comment text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (board_id, destination_slug, voter_session_key)
);

CREATE INDEX IF NOT EXISTS idx_family_board_votes_board
  ON public.family_board_votes (board_id, created_at DESC);

ALTER TABLE public.customer_wishlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_family_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_decision_boards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_board_votes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS customer_wishlists_self_all ON public.customer_wishlists;
CREATE POLICY customer_wishlists_self_all ON public.customer_wishlists
  FOR ALL TO authenticated
  USING (auth.uid() = customer_id)
  WITH CHECK (auth.uid() = customer_id);

DROP POLICY IF EXISTS customer_family_members_self_all ON public.customer_family_members;
CREATE POLICY customer_family_members_self_all ON public.customer_family_members
  FOR ALL TO authenticated
  USING (auth.uid() = customer_id)
  WITH CHECK (auth.uid() = customer_id);

DROP POLICY IF EXISTS family_decision_boards_self_all ON public.family_decision_boards;
CREATE POLICY family_decision_boards_self_all ON public.family_decision_boards
  FOR ALL TO authenticated
  USING (auth.uid() = customer_id)
  WITH CHECK (auth.uid() = customer_id);
