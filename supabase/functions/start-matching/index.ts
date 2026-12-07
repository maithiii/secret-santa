// Deploy with Supabase CLI. Configure RESEND_API_KEY, RESEND_FROM_EMAIL and APP_URL as function secrets.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Resend } from "https://esm.sh/resend@4";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type"};
function escapeHtml(value: string): string {
 const entities: Record<string, string> = {
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
 };
 return value.replace(/[&<>"']/g, (character) => entities[character]);
}
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 try{
  const auth=req.headers.get("Authorization");if(!auth)throw new Error("Authentication required.");
  const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const caller=createClient(url,anon,{global:{headers:{Authorization:auth}}});
  const {data:{user},error:ue}=await caller.auth.getUser();if(ue||!user)throw new Error("Authentication required.");
  const admin=createClient(url,service);
  const {data:profile}=await admin.from("profiles").select("role").eq("id",user.id).single();
  if(profile?.role!=="admin")throw new Error("Only the event administrator can start matching.");
  const {event_id}=await req.json();if(!event_id)throw new Error("Missing event id.");
  const resendKey=Deno.env.get("RESEND_API_KEY");
  const fromEmail=Deno.env.get("RESEND_FROM_EMAIL");
  const appUrl=Deno.env.get("APP_URL");
  if(!resendKey||!fromEmail||!appUrl)throw new Error("Matching is unavailable until email delivery is configured.");
  const resend=new Resend(resendKey);
  // PostgreSQL function takes an event row lock and commits the complete draw atomically.
  const {data:result,error}=await admin.rpc("perform_secret_santa_draw",{p_event_id:event_id});
  if(error)throw error;
  // The DB transaction creates durable email queue rows. Delivery is deliberately outside the draw transaction.
  const {data:jobs}=await admin.from("email_notifications").select("id,user_id,idempotency_key").eq("event_id",event_id).eq("delivery_status","queued");
  if(jobs?.length){
   for(const job of jobs){
    try{
     const {data:a}=await admin.from("secret_santa_assignments").select("recipient_participant_id,santa_user_id").eq("event_id",event_id).eq("santa_user_id",job.user_id).maybeSingle();
     // Assignment details are only loaded inside this trusted function; never returned to the admin browser.
     if(!a)throw new Error("Assignment not found.");
     const [{data:sender},{data:r}]=await Promise.all([
       admin.from("profiles").select("email").eq("id",a.santa_user_id).single(),
       admin.from("participants").select("display_name,wishlist,dislikes,message").eq("id",a.recipient_participant_id).single()
     ]);
     const to=sender?.email;if(!to||!r)throw new Error("Recipient details not found.");
     const html=`<div style="font-family:Georgia,serif;color:#234b3b;max-width:560px;margin:auto;padding:32px;background:#f7f0e3"><h1>Ho Ho Ho! 🎄</h1><p>Your Secret Santa mission is ready!</p><h2>You are preparing a gift for ${escapeHtml(r.display_name)}</h2><h3>Their wishlist</h3><ul>${(r.wishlist||[]).map((x:string)=>`<li>${escapeHtml(x)}</li>`).join("")}</ul><h3>Gifts they don't want</h3><p>${escapeHtml(r.dislikes||"No preferences shared.")}</p><h3>A little message</h3><p>${escapeHtml(r.message||"No message left — surprise them!")}</p><p>Budget: 100,000 VND · December 19, 2026 · Nhà Rum Rôn, Đà Lạt</p><p>Keep it a secret and make someone's Christmas magical!</p><a href="${appUrl}">Open your Christmas card</a></div>`;
     const sent=await resend.emails.send({from:`Christmas Secret Santa <${fromEmail}>`,to,subject:"Your Secret Santa Assignment is Ready! 🎄",html,headers:{"Idempotency-Key":job.idempotency_key}});
     if(sent.error)throw sent.error;
     await admin.from("email_notifications").update({delivery_status:"sent",provider_message_id:sent.data?.id,sent_at:new Date().toISOString()}).eq("id",job.id);
    }catch(e){await admin.from("email_notifications").update({delivery_status:"failed",last_error:String(e)}).eq("id",job.id);}
   }
  }
  return new Response(JSON.stringify({success:true,count:result?.count||0}),{headers:{...cors,"Content-Type":"application/json"}});
 }catch(e){return new Response(JSON.stringify({error:String(e)}),{status:400,headers:{...cors,"Content-Type":"application/json"}})}
});
