import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { supabaseAdmin } from '@/lib/supabase-admin';

const COOKIE = 'ss_session';
function secret() {
  const value = process.env.SESSION_SECRET;
  if (!value || value.length < 32) throw new Error('SESSION_SECRET must contain at least 32 characters.');
  return new TextEncoder().encode(value);
}
export async function createSession(participantId: string) {
  const token = await new SignJWT({ sub: participantId }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('7d').sign(secret());
  cookies().set(COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 7 });
}
export async function clearSession() { cookies().delete(COOKIE); }
export async function currentUser() {
  const token = cookies().get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    if (!payload.sub) return null;
    const { data: participant, error } = await supabaseAdmin.from('participants').select('id,event_id,login_name,display_name,registration_status').eq('id', payload.sub).maybeSingle();
    if (error || !participant) return null;
    const { data: roleRows } = await supabaseAdmin.from('account_roles').select('role').eq('participant_id', participant.id);
    return { ...participant, roles: (roleRows ?? []).map(r => r.role as string) };
  } catch { return null; }
}
export async function requireUser() {
  const user = await currentUser();
  if (!user) throw new Error('UNAUTHENTICATED');
  return user;
}
export async function requireAdmin() {
  const user = await requireUser();
  if (!user.roles.includes('ADMIN')) throw new Error('FORBIDDEN');
  return user;
}
