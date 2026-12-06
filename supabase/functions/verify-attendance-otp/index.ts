import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

async function hash(text:string){
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,"0")).join("");
}
Deno.serve(async(req)=>{
  if(req.method==="OPTIONS") return new Response("ok",{headers:corsHeaders});
  try{
    const body=await req.json();
    const identifier=String(body.identifier||body.school_email||"").trim();
    const isEmail=identifier.includes("@");
    if(!identifier||!body.organization_slug||!body.code) throw new Error("Verification details are required");
    if(isEmail?!/^[^\s@]+@bisu\.edu\.ph$/i.test(identifier):!/^[0-9]{6}$/.test(identifier)) throw new Error("Enter a valid Student ID or @bisu.edu.ph email address.");
    const service=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const {data:org,error:orgError}=await service.from("organizations").select("id,name").eq("slug",body.organization_slug).single();
    if(orgError||!org) throw new Error("Organization not found");
    const field=isEmail?"school_email":"student_id";
    const value=isEmail?identifier.toLowerCase():identifier;
    const {data:member,error:memberError}=await service.from("members").select("id,full_name,student_id,organization_id").eq("organization_id",org.id).eq(field,value).maybeSingle();
    if(memberError) throw memberError;
    if(!member) throw new Error("Invalid or expired verification code");
    const codeHash=await hash(String(body.code).trim());
    const {data:otp,error:otpError}=await service.from("attendance_otps").select("id").eq("member_id",member.id).eq("code_hash",codeHash).is("used_at",null).gt("expires_at",new Date().toISOString()).order("created_at",{ascending:false}).limit(1).maybeSingle();
    if(otpError) throw otpError;
    if(!otp) throw new Error("Invalid or expired verification code");
    const {error:consumeError}=await service.from("attendance_otps").update({used_at:new Date().toISOString()}).eq("id",otp.id);
    if(consumeError) throw consumeError;
    const {data:records,error:recordsError}=await service.from("attendance").select("attendance_timestamp,status,event_id,attendance_type").eq("member_id",member.id).order("attendance_timestamp",{ascending:false});
    if(recordsError) throw recordsError;
    const eventIds=(records||[]).map(r=>r.event_id);
    let events:any[]=[];
    if(eventIds.length){
      const {data,error:eventError}=await service.from("events").select("id,event_name,event_date").in("id",eventIds);
      if(eventError) throw eventError;
      events=data||[];
    }
    const eventById=Object.fromEntries(events.map(e=>[e.id,e]));
    const attendance=(records||[]).map(r=>({
      event_name:eventById[r.event_id]?.event_name||"Event",
      event_date:eventById[r.event_id]?.event_date||"",
      attendance_timestamp:r.attendance_timestamp,
      attendance_type:r.attendance_type,
      status:r.status
    }));
    return new Response(JSON.stringify({member:{...member,organization_name:org.name},attendance}),{headers:{...corsHeaders,"Content-Type":"application/json"}});
  }catch(error){
    return new Response(JSON.stringify({error:error.message||"Verification failed"}),{status:400,headers:{...corsHeaders,"Content-Type":"application/json"}});
  }
});
