import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok",{headers:corsHeaders});
  try {
    const auth = req.headers.get("Authorization");
    if (!auth?.startsWith("Bearer ")) throw new Error("Administrator authentication required");
    const accessToken = auth.slice("Bearer ".length).trim();
    if (!accessToken) throw new Error("Administrator authentication required");
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {global:{headers:{Authorization:auth}}});
    const { data:{user}, error:userError } = await supabase.auth.getUser(accessToken);
    if (userError || !user) throw new Error("Administrator authentication required");

    const service = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const body = await req.json();
    if (!body.organization_slug || typeof body.organization_slug !== "string") throw new Error("Choose an organization");
    const { data:organization } = await service.from("organizations").select("id,slug").eq("slug",body.organization_slug).maybeSingle();
    if (!organization) throw new Error("Organization not found");
    const { data:admins } = await service.from("admin_users").select("organization_id,role").eq("user_id",user.id);
    const isPlatformAdmin = (admins || []).some(admin => admin.role === "platform_admin");
    const canManageOrganization = (admins || []).some(admin =>
      admin.organization_id === organization.id &&
      ["organization_admin","officer","sub_admin"].includes(admin.role)
    );
    if (!isPlatformAdmin && !canManageOrganization) throw new Error("Unauthorized organization");
    if (!body.qr_token || typeof body.qr_token !== "string") throw new Error("Invalid QR code");
    const tokenHash = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(body.qr_token));
    const hash = [...new Uint8Array(tokenHash)].map(b=>b.toString(16).padStart(2,"0")).join("");

    const { data:member } = await service.from("members").select("id,organization_id,full_name,status").eq("qr_token_hash",hash).maybeSingle();
    if (!member || member.status !== "active") throw new Error("Invalid or inactive QR code");
    if (member.organization_id !== organization.id) throw new Error("Member belongs to a different organization");

    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const { data:events,error:eventError } = await service.from("events")
      .select("id,organization_id,event_name,entrance_opens_at,entrance_closes_at,exit_opens_at,exit_closes_at")
      .eq("organization_id",organization.id)
      .neq("status","cancelled")
      .or(`and(entrance_opens_at.lte.${nowIso},entrance_closes_at.gt.${nowIso}),and(exit_opens_at.lte.${nowIso},exit_closes_at.gt.${nowIso})`);
    if (eventError) throw eventError;
    const openSessions = (events || []).flatMap(event => {
      const entranceOpens = Date.parse(event.entrance_opens_at);
      const entranceCloses = Date.parse(event.entrance_closes_at);
      const exitOpens = Date.parse(event.exit_opens_at);
      const exitCloses = Date.parse(event.exit_closes_at);
      const sessions = [];
      if (now >= entranceOpens && now < entranceCloses) sessions.push({event,type:"entrance"});
      if (now >= exitOpens && now < exitCloses) sessions.push({event,type:"exit"});
      return sessions;
    });
    if (!openSessions.length) throw new Error("Entrance or exit attendance is not open at this time");
    if (openSessions.length > 1) throw new Error("Multiple event attendance sessions are open. Please contact an administrator");
    const {event,type:attendanceType} = openSessions[0];

    const { error } = await service.from("attendance").insert({
      organization_id:event.organization_id,
      event_id:event.id,
      member_id:member.id,
      attendance_type:attendanceType,
      status:"present"
    });
    const sessionName = attendanceType === "entrance" ? "Entrance" : "Exit";
    if (error?.code==="23505") return new Response(JSON.stringify({
      status:"duplicate",
      message:`${sessionName} already recorded: ${member.full_name}`,
      member_name:member.full_name,
      attendance_type:attendanceType
    }),{headers:{...corsHeaders,"Content-Type":"application/json"}});
    if (error) throw error;
    return new Response(JSON.stringify({
      status:"success",
      message:`${sessionName} attendance recorded: ${member.full_name}`,
      member_name:member.full_name,
      attendance_type:attendanceType
    }),{headers:{...corsHeaders,"Content-Type":"application/json"}});
  } catch (error) {
    return new Response(JSON.stringify({error:error.message||"Attendance recording failed"}),{status:400,headers:{...corsHeaders,"Content-Type":"application/json"}});
  }
});
