import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

export async function POST(req: Request) {
  const client = await supabaseServer();
  const { data: { user } } = await client.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  }

  const body = await req.json();
  const name = String(body.name || "").trim();
  const wishlist = Array.isArray(body.wishlist)
    ? body.wishlist.map((wish: unknown) => String(wish).trim()).filter(Boolean)
    : [];
  const note = String(body.note || "").trim();

  if (!name || name.length > 60) {
    return NextResponse.json({ error: "Tên bắt buộc, tối đa 60 ký tự." }, { status: 400 });
  }
  if (wishlist.length > 5) {
    return NextResponse.json({ error: "Wishlist tối đa 5 mục." }, { status: 400 });
  }
  if (note.length > 1000) {
    return NextResponse.json({ error: "Lời nhắn tối đa 1.000 ký tự." }, { status: 400 });
  }

  const { data, error } = await client.rpc("register_participant", {
    p_name: name,
    p_wishlist: wishlist,
    p_note: note || null,
  });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, profile: data.profile, matched: data.matched });
}
