DROP POLICY IF EXISTS "anyone signed in can subscribe" ON public.email_subscribers;
CREATE POLICY "users subscribe themselves" ON public.email_subscribers
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND char_length(email) <= 254
    AND email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    AND source = 'feedback_page'
  );
