# Christmas Secret Santa 2026

A React and Vite site for a Christmas gift exchange. Supabase provides email sign-in, a database with row-level security, and an Edge Function for the one-time draw.

## Local development

Run `npm ci` and copy `.env.example` to `.env.local`. Set the Supabase URL and publishable key for the target project. Set `VITE_REGISTRATION_OPEN=true` for local testing with a local Supabase email catcher, then run `npm run dev`.

## Supabase

Link the dedicated Secret Santa project. Review `supabase db push --dry-run` and apply the migrations with `supabase db push`. The migrations seed one event. Deploy the Edge Function with `supabase functions deploy start-matching`.

On the hosted project, set the Auth Site URL and allowed redirect to `https://maithiii.github.io/secret-santa/`. Keep public signups closed until email delivery is ready. Use a separate local or staging event for draw tests.

To open registration, configure Resend SMTP in Supabase Auth with a verified sender. Store `RESEND_API_KEY`, `RESEND_FROM_EMAIL` and `APP_URL` as Supabase Edge Function secrets. Use the Pages URL for `APP_URL`. Enable email signups, verify sign-in with the organizer, and promote that verified user's profile to `admin` through a trusted database connection. The browser uses the profile's stored role. Use a test recipient to verify delivery before opening the event.

## GitHub Pages

Select **GitHub Actions** under **Settings → Pages**. Set repository Actions variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to the project URL and publishable key. Set `VITE_REGISTRATION_OPEN=true` only after SMTP and the Edge Function are configured. Run the Pages workflow again after changing a variable. The site is built into `dist` and published under `/secret-santa/`.
