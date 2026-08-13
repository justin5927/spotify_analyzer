select cron.alter_job(
  (select jobid from cron.job where jobname = 'soundmetrics-audio'),
  schedule := '*/5 * * * *'
);