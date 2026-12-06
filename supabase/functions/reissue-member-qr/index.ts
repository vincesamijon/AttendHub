import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" }
  });
}

function createToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return [...bytes].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

async function hashStudentId(organizationId: string, studentId: string, key: string) {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const digest = await crypto.subtle.sign(
    "HMAC",
    cryptoKey,
    new TextEncoder().encode(`${organizationId}:${studentId}`)
  );
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);

  try {
    const body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return jsonResponse({ error: "Choose an organization and enter a valid six-digit Student ID." }, 400);
    }
    const organizationSlug = typeof body.organization_slug === "string" ? body.organization_slug.trim() : "";
    const studentId = typeof body.student_id === "string" ? body.student_id.trim() : "";
    if (!organizationSlug || !/^[0-9]{6}$/.test(studentId)) {
      return jsonResponse({ error: "Choose an organization and enter a valid six-digit Student ID." }, 400);
    }

    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    if (!serviceRoleKey || !supabaseUrl) throw new Error("Supabase service configuration is missing.");

    const service = createClient(supabaseUrl, serviceRoleKey);
    const { data: organization, error: organizationError } = await service
      .from("organizations")
      .select("id")
      .eq("slug", organizationSlug)
      .maybeSingle();
    if (organizationError) throw organizationError;
    if (!organization) return jsonResponse({ error: "Choose a valid organization." }, 400);

    const studentIdHash = await hashStudentId(organization.id, studentId, serviceRoleKey);
    const { data: requestAllowed, error: limitError } = await service.rpc("consume_qr_reissue_request", {
      p_organization_id: organization.id,
      p_student_id_hash: studentIdHash
    });
    if (limitError) throw limitError;
    if (!requestAllowed) {
      return jsonResponse({ message: "A QR pass could not be issued. Check the Student ID or try again tomorrow." });
    }

    const { data: member, error: memberError } = await service
      .from("members")
      .select("id,full_name,student_id,status")
      .eq("organization_id", organization.id)
      .eq("student_id", studentId)
      .maybeSingle();
    if (memberError) throw memberError;
    if (!member || member.status !== "active") {
      return jsonResponse({ message: "A QR pass could not be issued. Check the Student ID or try again tomorrow." });
    }

    const token = createToken();
    const tokenHash = await sha256(token);
    const { error: updateError } = await service
      .from("members")
      .update({ qr_token_hash: tokenHash })
      .eq("id", member.id)
      .eq("organization_id", organization.id)
      .select("id")
      .single();
    if (updateError) throw updateError;

    return jsonResponse({
      qr_token: token,
      member: {
        full_name: member.full_name,
        student_id: member.student_id
      }
    });
  } catch (error) {
    console.error("Member QR reissue failed:", error);
    return jsonResponse({ error: "Unable to issue a QR pass right now. Please try again later." }, 500);
  }
});
