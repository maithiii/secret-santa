# HK15 Christmas Secret Santa — UI refresh package

## What changed
- Refreshed the existing dark forest-green / burgundy styling toward the supplied Figma direction.
- Kept the existing music-note control, local audio-file selection, looping playback, pause/resume, and status toast.
- Kept the snowfall toggle and its local preference.
- Added all 14 newly supplied SVG screens under `public/figma-exports/screen-01.svg` through `screen-14.svg` as design references.
- Updated the participant flow:
  - After registration, My Space shows **You're on the list!** with live registration count/progress.
  - My Space unlocks **Merry Christmas!** when registrations reach the target (11) or after the configured deadline.
  - Gift reveal remains conditional on the backend `MATCHED` status.
- Added `/api/registration-progress` and migration `0002_registration_progress.sql`. The function returns aggregate event progress only; it does not expose participant records.

## Local run
1. Extract the ZIP and open the `hk15-v3` folder.
2. Copy `.env.example` to `.env.local`.
3. Fill `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Keep the service role key server-side only if your deployment uses it.
4. Run:
   ```bash
   npm install
   npm run dev
   ```
5. Open `http://localhost:3000`.

## Supabase migration
- If `0001_init.sql` has not been applied, apply it first.
- Apply `0002_registration_progress.sql` once to add the aggregate progress RPC.
- Do not rerun `0001_init.sql` on a database that already contains the event and participant tables.
- Configure Google OAuth in Supabase and allow `http://localhost:3000/auth/callback` as a redirect URL.

## Verification status and known limitation
The source package was updated, but dependency installation timed out in this environment, so a production `next build` could not be completed here. Please run `npm install` and `npm run build` locally before deployment.

The registration gate is a frontend visibility gate. The backend matching job remains responsible for setting `event_state.status = 'MATCHED'`; reaching the deadline alone does not magically create assignments unless the configured cron/job invokes `run_matching('DEADLINE')`.
