-- Apply after deploying the museum Edge Function.
-- Replace the project URL below when copying this project to a different Supabase instance.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.schedule('museum-daily-cleanup', '15 2 * * *', $job$
  select net.http_post(
    url := 'https://ubiedoyqlgstendiuqmi.supabase.co/functions/v1/museum/cleanup',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select secret from museum_private.settings where name = 'maintenance')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 90000
  );
$job$);
