import {NextResponse} from "next/server";import {supabaseServer} from "@/lib/supabase/server";
export async function GET(req:Request){const u=new URL(req.url);const code=u.searchParams.get("code");if(code){const s=await supabaseServer();await s.auth.exchangeCodeForSession(code)}return NextResponse.redirect(new URL("/",u.origin))}
