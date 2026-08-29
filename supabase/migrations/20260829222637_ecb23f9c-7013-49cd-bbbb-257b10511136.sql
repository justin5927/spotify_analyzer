CREATE TABLE public.roadmap_items (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  title text NOT NULL,
  detail text,
  tag text NOT NULL DEFAULT 'Planned',
  sort_order integer NOT NULL DEFAULT 0,
  is_visible boolean NOT NULL DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

GRANT SELECT ON public.roadmap_items TO authenticated;
GRANT SELECT ON public.roadmap_items TO anon;
GRANT ALL ON public.roadmap_items TO service_role;

ALTER TABLE public.roadmap_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "roadmap visible to everyone" ON public.roadmap_items
  FOR SELECT TO anon, authenticated USING (is_visible);

CREATE TRIGGER update_roadmap_items_updated_at
  BEFORE UPDATE ON public.roadmap_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.roadmap_items (title, detail, tag, sort_order) VALUES
  ('Listening streaks & milestones', 'Track consecutive-day listening streaks and celebrate lifetime milestones.', 'Planned', 10),
  ('Wrapped-style yearly recap', 'An end-of-year summary with your top tracks, artists, and listening patterns.', 'Planned', 20),
  ('Mood-based playlist presets', 'One-tap playlist builder presets like Focus, Workout, and Wind Down.', 'Exploring', 30),
  ('Friend listening comparisons', 'Compare taste overlap with friends who also use SoundMetrics.', 'Exploring', 40),
  ('Export charts as images', 'Download any chart as a shareable image.', 'Exploring', 50);

CREATE TABLE public.email_subscribers (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  email text NOT NULL UNIQUE,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  source text NOT NULL DEFAULT 'feedback_page',
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

GRANT INSERT ON public.email_subscribers TO authenticated;
GRANT ALL ON public.email_subscribers TO service_role;

ALTER TABLE public.email_subscribers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "anyone signed in can subscribe" ON public.email_subscribers
  FOR INSERT TO authenticated WITH CHECK (true);

CREATE TRIGGER update_email_subscribers_updated_at
  BEFORE UPDATE ON public.email_subscribers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();