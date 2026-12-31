# Order email setup
Test on a staging project first.

1. Resend: verify your sending domain and create an API key.
2. SQL editor: run `supabase/migrations/001_email_automation.sql`.
3. Secrets:
   `supabase secrets set RESEND_API_KEY=... EMAIL_FROM="LexoFrag <orders@yourdomain>" CRON_SECRET=<long random> TURNSTILE_SECRET_KEY=...`
4. Deploy:
   `supabase functions deploy send-emails --no-verify-jwt`
   `supabase functions deploy checkout-ticket --no-verify-jwt`
5. Edit the placeholders in `002_schedule.sql`, then run it.
6. Turnstile: create a widget, put the site key in `CHECKOUT_SITE_KEY` (js/store.js), and deploy the site.
7. After a test checkout works, enforce it:
   `update public.app_settings set value='true' where key='require_captcha';`

Problems: `select * from email_outbox order by id desc;` shows status and last_error.
