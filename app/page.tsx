import { supabaseServer } from "@/lib/supabase/server";
import { EVENT } from "@/lib/event";
import Main from "@/components/Main";
export default async function Page() {
  const supabaseConfigured = !!(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  let user: { id: string; email?: string } | null = null;
  let profile: { display_name: string; wishlist: string[]; message_to_santa: string | null } | null = null;
  let matched = false;
  if (supabaseConfigured) {
    const s = await supabaseServer();
    const result = await s.auth.getUser();
    user = result.data.user;
    if (user) {
      const { data } = await s.from("participants").select("display_name,wishlist,message_to_santa").eq("user_id", user.id).maybeSingle();
      profile = data;
      const { data: state } = await s.from("event_state").select("status").eq("id", 1).single();
      matched = state?.status === "MATCHED";
    }
  }
  return <Main user={user ? { id: user.id, email: user.email || "" } : null} profile={profile} matched={matched} event={EVENT} supabaseConfigured={supabaseConfigured} />;
}
