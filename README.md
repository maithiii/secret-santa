# Secret Santa · Đà Lạt 2026

A Next.js + TypeScript + Supabase starter implementation for the Christmas gift exchange.

## Included in this source package

- Login Name + Password registration and login (no email, access code, or recovery code).
- Password hashing with bcrypt (cost 12); password hashes are never returned by API routes.
- One participant account can have both `ADMIN` and `PARTICIPANT` roles.
- Participant profile and wishlist editing (maximum five items; locked after matching).
- Admin participant list and one-time random derangement matching (no self-assignment; reciprocal pairs allowed).
- Assignment recipient detail, separate conversation records, anonymous message API, and one-time gift-prepared notification database function.
- Burgundy / forest-green / warm-cream responsive UI foundation.

## Important implementation notes

This is a first runnable application foundation, not a fully production-certified deployment. The chat UI, in-app notification center, gift-status controls in the participant screen, registration validity workflow, rate limiting, audit logging, CSRF hardening, and automated tests still need a follow-up implementation pass. Chat message APIs are included, but the current dashboard does not yet render a complete chat interface. Do not announce the event or use this for real participant data until the remaining items and security review are complete.

## 1. Requirements

- Node.js 20+
- A Supabase project
- npm

## 2. Configure Supabase

1. Create a Supabase project.
2. Open SQL Editor and run `supabase/schema.sql`.
3. Create an event admin account. Generate a bcrypt hash using the same bcryptjs package (cost 12), insert a participant into `participants` using the event UUID in the SQL file, then insert **both** `ADMIN` and `PARTICIPANT` rows into `account_roles` for that participant ID.
4. Keep the Supabase service-role key private. It is used only by server-side code.

Example admin hash generation from the project directory:

```bash
node -e "const b=require('bcryptjs'); b.hash('REPLACE_WITH_A_LONG_PASSWORD',12).then(console.log)"
```

Then use the returned hash in SQL:

```sql
insert into public.participants(event_id,login_name,normalized_login_name,display_name,password_hash)
values ('00000000-0000-4000-8000-000000000001','admin','admin','Event Admin','PASTE_BCRYPT_HASH_HERE')
returning id;
```

Use the returned ID in:

```sql
insert into public.account_roles(participant_id,role)
values ('RETURNED_PARTICIPANT_UUID','ADMIN'),('RETURNED_PARTICIPANT_UUID','PARTICIPANT');
```

Never expose the service-role key or allow public registration to choose a role.

## 3. Run locally

```bash
cp .env.example .env.local
# Fill in Supabase URL, anon key, service-role key, and a random SESSION_SECRET (32+ chars)
npm install
npm run dev
```

Open http://localhost:3000.

## 4. Deploy

Push this folder to a private Git repository, import it into Vercel, and configure the same environment variables in Vercel Project Settings. Deploy only after completing the remaining UI, security, and test work.

## Business rules encoded

- Event: 19 December 2026, Asia/Ho_Chi_Minh; Nhà Rum Rôn, 15A/2 Lê Hồng Phong, Phường 4, Đà Lạt; budget 100,000 VND.
- Each participant gives to one different participant and receives from one participant. Matching is random, one-time, and allows reciprocal pairs.
- Admin can see registration list/count and start matching but the admin participant-list API never returns assignments.
- Admin has no special ability to inspect other participants' private chats. Admin's own participant conversations are still accessible as a participant.
- Chat close time is stored as 19 December 2026 23:59:59 Asia/Ho_Chi_Minh; message API becomes read-only afterward. Message history remains stored.
- Gift prepared notification is inserted once per assignment by a database function with a unique constraint.
- No password recovery exists in this version. Forgotten passwords require an out-of-band administrator process; no self-service reset is implemented.
