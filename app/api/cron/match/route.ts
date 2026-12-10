import { NextResponse } from "next/server";
import { EVENT } from "@/lib/event";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const deadline = new Date(EVENT.deadline);
  const now = Date.now();
  if (now <= deadline.getTime() || new Date(now).getUTCFullYear() !== deadline.getUTCFullYear()) {
    return NextResponse.json({ status: "NOT_DUE" });
  }

  const { data, error } = await supabaseAdmin().rpc("run_matching", { p_reason: "DEADLINE" });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data);
}
