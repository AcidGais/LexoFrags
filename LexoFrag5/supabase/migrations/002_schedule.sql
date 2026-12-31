-- Run after deploying the functions. Replace both placeholders.
select cron.schedule('send-emails', '* * * * *', $$
  select net.http_post(
    url := 'https://YOUR-PROJECT-REF.supabase.co/functions/v1/send-emails',
    headers := '{"x-cron-secret":"YOUR-CRON-SECRET"}'::jsonb)
$$);
