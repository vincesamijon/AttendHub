import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

function jsonResponse(body:Record<string,unknown>,status=200){
  return new Response(JSON.stringify(body),{status,headers:{...corsHeaders,"Content-Type":"application/json"}});
}

Deno.serve(async(req)=>{
  if(req.method==="OPTIONS") return new Response("ok",{headers:corsHeaders});
  if(req.method!=="POST") return jsonResponse({error:"Method not allowed."},405);

  try{
    let body:unknown;
    try{
      body=await req.json();
    }catch{
      return jsonResponse({error:"Invalid request body."},400);
    }
    if(!body||typeof body!=="object"||Array.isArray(body)) return jsonResponse({error:"Invalid request body."},400);
    const requestBody=body as Record<string,unknown>;
    const identifier=String(requestBody.identifier||"").trim();
    const isEmail=identifier.includes("@");
    const organizationSlug=String(requestBody.organization_slug||"").trim();
    if(!identifier||!organizationSlug) return jsonResponse({error:"Student ID or email and organization are required."},400);
    if(isEmail?!/^[^\s@]+@bisu\.edu\.ph$/i.test(identifier):!/^[0-9]{6}$/.test(identifier)){
      return jsonResponse({error:"Enter a valid Student ID or @bisu.edu.ph email address."},400);
    }

    const service=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const {data:organization,error:organizationError}=await service
      .from("organizations")
      .select("id,name")
      .eq("slug",organizationSlug)
      .maybeSingle();
    if(organizationError) throw organizationError;
    if(!organization) return jsonResponse({error:"Organization not found."},404);

    const ip=req.headers.get("cf-connecting-ip")||req.headers.get("x-forwarded-for")||"unknown";
    const fifteenMinutesAgo=new Date(Date.now()-15*60*1000).toISOString();
    const {count,error:limitError}=await service
      .from("registration_attempts")
      .select("id",{count:"exact",head:true})
      .eq("organization_id",organization.id)
      .eq("ip_identifier",ip)
      .eq("attempt_status","attendance_lookup")
      .gte("created_at",fifteenMinutesAgo);
    if(limitError) throw limitError;
    if((count||0)>=10) return jsonResponse({error:"Too many lookup attempts. Please wait and try again later."},429);

    const {error:attemptError}=await service.from("registration_attempts").insert({
      organization_id:organization.id,
      ip_identifier:ip,
      attempt_status:"attendance_lookup"
    });
    if(attemptError) throw attemptError;

    const field=isEmail?"school_email":"student_id";
    const value=isEmail?identifier.toLowerCase():identifier;
    const {data:member,error:memberError}=await service
      .from("members")
      .select("id,full_name,student_id,organization_id")
      .eq("organization_id",organization.id)
      .eq(field,value)
      .maybeSingle();
    if(memberError) throw memberError;
    if(!member) return jsonResponse({error:"No matching member was found in the selected organization."},404);

    const {data:records,error:recordsError}=await service
      .from("attendance")
      .select("attendance_timestamp,status,event_id,attendance_type")
      .eq("member_id",member.id)
      .order("attendance_timestamp",{ascending:false});
    if(recordsError) throw recordsError;

    const eventIds=(records||[]).map(record=>record.event_id);
    let events:{id:string,event_name:string,event_date:string}[]=[];
    if(eventIds.length){
      const {data,error:eventError}=await service
        .from("events")
        .select("id,event_name,event_date")
        .in("id",eventIds);
      if(eventError) throw eventError;
      events=data||[];
    }
    const eventById=Object.fromEntries(events.map(event=>[event.id,event]));
    const attendance=(records||[]).map(record=>({
      event_name:eventById[record.event_id]?.event_name||"Event",
      event_date:eventById[record.event_id]?.event_date||"",
      attendance_timestamp:record.attendance_timestamp,
      attendance_type:record.attendance_type,
      status:record.status
    }));

    return jsonResponse({
      member:{full_name:member.full_name,student_id:member.student_id,organization_name:organization.name},
      attendance
    });
  }catch(error){
    console.error("Attendance lookup failed",error);
    return jsonResponse({error:"Unable to retrieve attendance records right now."},500);
  }
});
