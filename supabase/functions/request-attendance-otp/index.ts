import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

async function hash(text:string) {
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,"0")).join("");
}
Deno.serve(async(req)=>{
  if(req.method==="OPTIONS") return new Response("ok",{headers:corsHeaders});
  try{
    const body=await req.json();
    const identifier=String(body.identifier||body.school_email||"").trim();
    const isEmail=identifier.includes("@");
    if(!identifier||!body.organization_slug) throw new Error("Student ID or email and organization are required");
    if(isEmail?!/^[^\s@]+@bisu\.edu\.ph$/i.test(identifier):!/^[0-9]{6}$/.test(identifier)) throw new Error("Enter a valid Student ID or @bisu.edu.ph email address.");
    const service=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const {data:org,error:orgError}=await service.from("organizations").select("id").eq("slug",body.organization_slug).single();
    if(orgError||!org) throw new Error("Organization not found");
    const field=isEmail?"school_email":"student_id";
    const value=isEmail?identifier.toLowerCase():identifier;
    const {data:member,error:memberError}=await service.from("members").select("id,school_email").eq("organization_id",org.id).eq(field,value).maybeSingle();
    if(memberError) throw memberError;
    if(!member) {
      return new Response(JSON.stringify({message:"If this matches a member, a verification code will be sent to the email on file."}),{headers:{...corsHeaders,"Content-Type":"application/json"}});
    }
    const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,"0");
    const {error:otpError}=await service.from("attendance_otps").insert({member_id:member.id,code_hash:await hash(code),expires_at:new Date(Date.now()+10*60*1000).toISOString()});
    if(otpError) throw otpError;

    const resendKey=Deno.env.get("RESEND_API_KEY");
    if(resendKey){
      const emailResponse=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:`Bearer ${resendKey}`,"Content-Type":"application/json"},body:JSON.stringify({from:Deno.env.get("RESEND_FROM_EMAIL")||"AttendHub <noreply@example.com>",to:[member.school_email],subject:"Your AttendHub verification code",html:`<p>Your verification code is <strong>${code}</strong>. It expires in 10 minutes.</p>`})});
      if(!emailResponse.ok) throw new Error("Unable to send the verification code. Please try again later.");
    } else throw new Error("Attendance email delivery is not configured. Please contact the administrator.");
    return new Response(JSON.stringify({message:"If this matches a member, a verification code will be sent to the email on file."}),{headers:{...corsHeaders,"Content-Type":"application/json"}});
  }catch(error){
    return new Response(JSON.stringify({error:error.message||"Unable to send verification code"}),{status:400,headers:{...corsHeaders,"Content-Type":"application/json"}});
  }
});
