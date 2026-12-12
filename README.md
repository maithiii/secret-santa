# HK15 Christmas — integrated Next.js frontend + Supabase backend

This revision fixes the mismatch between the standalone HTML prototype and the app served by `npm run dev`.

## What changed
- The actual Next.js route `/` now renders the HK15 Christmas experience: the class photo hero, reunion copy, event facts, three story cards, dark forest-green/burgundy palette, responsive layout, snowfall, and snow/music controls.
- The real app now follows the agreed UX flow: Home → My Registration → Google OAuth → Registration Form → Registration Success → My Space → My Great Baby / My Secret Santa.
- Private navigation is shown only after a participant has registered. The two chat screens are available only after matching.
- Registration and chat use the existing API routes and Supabase RPCs; the frontend no longer uses the unrelated generic light-theme screen.
- When Supabase environment variables are absent, `npm run dev` still renders the public Home page in preview mode instead of crashing on the server. The login screen explains which configuration is missing.

## Run the app locally
1. Install Node.js LTS.
2. Extract this ZIP.
3. Open a terminal in the `hk15-v3` folder (the folder containing `package.json`).
4. Run:
   ```bash
   npm install
   npm run dev
   ```
5. Open http://localhost:3000.

You can view the Home page and responsive layout without Supabase credentials. Google login, registration persistence, assignments, and cross-account chat require Supabase configuration.

## Configure real authentication and backend
1. Create a Supabase project.
2. Copy `.env.example` to `.env.local` in the same folder as `package.json`.
3. Set:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (server only; never expose it in browser code)
   - `CRON_SECRET`
4. Run `supabase/migrations/0001_init.sql` in Supabase SQL Editor.
5. Enable Google as an Auth provider in Supabase and configure the Google OAuth client and redirect URLs. Add `http://localhost:3000/auth/callback` as a local callback URL.
6. Stop and restart the dev server after changing `.env.local`.

## Important behavior
- Any Google account can sign in; there is no email allowlist.
- A signed-in user without a registration record is taken to My Registration.
- After registration is saved, the user can open My Space.
- My Great Baby is the outgoing assignment chat; My Secret Santa is the incoming assignment chat.
- Assignment details and chat history are retrieved through authenticated server API/RPC calls.
- Chat is read-only after the event close time in the UI; server-side database rules must also be verified before production.
- Snow preference is stored in localStorage. The bundled Michael Bublé recording of “It's Beginning To Look A Lot Like Christmas” loops automatically on page load. If the browser blocks autoplay, playback starts on the first click, tap, or eligible keypress. The music button pauses or resumes playback until the next reload.
- `demo/index.html` and `public/demo.html` are standalone prototype references only. The integrated Next.js application is the root route `/`.

## Vercel deployment

Connect Vercel to `maithiii/secret-santa` and set the four variables from `.env.example`. Use the HK15 Supabase project, whose schema differs from the previous Vite version. Keep the service-role key and cron secret server-side.

In Google Cloud, use an OAuth Web Client and the callback shown by the Supabase Google provider. In Supabase Auth, set the Vercel production URL as the Site URL and allow the exact Vercel URL ending in `/auth/callback`.

Registration closes at 23:59:59 on 12 December 2026 in Vietnam (UTC+7). The Vercel production cron is scheduled for 17:00 UTC on 12 December, immediately after the cutoff. Matching also runs when the event reaches 12 registrations. Verify the cron and login before switching off GitHub Pages.

## Validation status
Run `npm ci` and `npm run build` for the production check. Validate Google sign-in, registration and two-account chat in a separate test environment before cutover.
