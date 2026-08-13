SELECT cron.schedule(
  'soundmetrics-audio',
  '30 * * * *',
  $$
  select net.http_post(
    url := 'https://project--bfc8631d-0190-4537-8bc6-afb57a298576-dev.lovable.app/api/public/hooks/analyze-audio',
    headers := '{"Content-Type": "application/json", "apikey": "sb_publishable_uX_QMVz2nKo0SJmHgHQceQ_oFmslZ47"}'::jsonb,
    body := '{}'::jsonb
  );
  $$
);