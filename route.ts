import { requireAdmin } from '@/lib/session';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { errorResponse,json } from '@/lib/http';
export async function POST(){try{const admin=await requireAdmin();const {data,error}=await supabaseAdmin.rpc('start_secret_santa_matching',{p_event_id:admin.event_id});if(error)throw error;return json({ok:true,result:data});}catch(e){return errorResponse(e)}}
