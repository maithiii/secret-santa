import { createServerClient, type SetAllCookies } from "@supabase/ssr";
import { cookies } from "next/headers";

export async function supabaseServer() {
  const jar = await cookies();
  const setAll: SetAllCookies = (items) => {
    try {
      items.forEach(({ name, value, options }) => jar.set(name, value, options));
    } catch {
      // Server components cannot set cookies. Route handlers can.
    }
  };

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { getAll: () => jar.getAll(), setAll } },
  );
}
