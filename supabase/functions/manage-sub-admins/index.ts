import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

const bisuEmailPattern = /^[^\s@]+@bisu\.edu\.ph$/i;

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);

  try {
    const authorization = req.headers.get("Authorization");
    if (!authorization?.startsWith("Bearer ")) return jsonResponse({ error: "Administrator authentication required." }, 401);
    const accessToken = authorization.slice("Bearer ".length).trim();
    if (!accessToken) return jsonResponse({ error: "Administrator authentication required." }, 401);

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return jsonResponse({ error: "Invalid request body." }, 400);
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) return jsonResponse({ error: "Invalid request body." }, 400);

    const requestBody = body as Record<string, unknown>;
    const action = typeof requestBody.action === "string" ? requestBody.action : "create";
    const organizationSlug = typeof requestBody.organization_slug === "string" ? requestBody.organization_slug.trim() : "";
    if (!organizationSlug) return jsonResponse({ error: "Choose an organization." }, 400);
    if (!["list", "create", "revoke", "restore"].includes(action)) return jsonResponse({ error: "Invalid sub-admin action." }, 400);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const authenticatedClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authorization } } });
    const { data: { user }, error: userError } = await authenticatedClient.auth.getUser(accessToken);
    if (userError || !user) return jsonResponse({ error: "Administrator authentication required." }, 401);

    const { data: organization, error: organizationError } = await service
      .from("organizations")
      .select("id,slug")
      .eq("slug", organizationSlug)
      .maybeSingle();
    if (organizationError) throw organizationError;
    if (!organization) return jsonResponse({ error: "Organization not found." }, 404);

    const { data: callerRoles, error: rolesError } = await service
      .from("admin_users")
      .select("organization_id,role")
      .eq("user_id", user.id);
    if (rolesError) throw rolesError;
    const isPlatformAdmin = (callerRoles || []).some(role => role.role === "platform_admin");
    const canManageSubAdmins = (callerRoles || []).some(role =>
      role.organization_id === organization.id && role.role === "organization_admin"
    );
    if (!isPlatformAdmin && !canManageSubAdmins) {
      return jsonResponse({ error: "Only an organization administrator can manage sub-admins." }, 403);
    }

    if (action === "list") {
      const { data: subAdminRoles, error: listError } = await service
        .from("admin_users")
        .select("user_id,created_at,role")
        .eq("organization_id", organization.id)
        .in("role", ["sub_admin", "revoked_sub_admin"])
        .order("created_at", { ascending: true });
      if (listError) throw listError;

      const accounts = await Promise.all((subAdminRoles || []).map(async subAdmin => {
        const { data, error } = await service.auth.admin.getUserById(subAdmin.user_id);
        if (error || !data.user) throw error || new Error("Could not load a sub-admin account.");
        return {
          user_id: subAdmin.user_id,
          email: data.user.email || "",
          created_at: subAdmin.created_at,
          role: subAdmin.role
        };
      }));
      return jsonResponse({
        subAdmins: accounts.filter(account => account.role === "sub_admin"),
        revokedSubAdmins: accounts.filter(account => account.role === "revoked_sub_admin")
      });
    }

    if (action === "revoke") {
      const userId = typeof requestBody.user_id === "string" ? requestBody.user_id.trim() : "";
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) {
        return jsonResponse({ error: "Select a valid sub-admin account." }, 400);
      }

      const { data: revokedRole, error: revokeError } = await service
        .from("admin_users")
        .update({ role: "revoked_sub_admin" })
        .eq("organization_id", organization.id)
        .eq("user_id", userId)
        .eq("role", "sub_admin")
        .select("id")
        .maybeSingle();
      if (revokeError) throw revokeError;
      if (!revokedRole) return jsonResponse({ error: "This sub-admin no longer has access to the organization." }, 404);
      return jsonResponse({ revoked: true });
    }

    if (action === "restore") {
      const email = typeof requestBody.email === "string" ? requestBody.email.trim().toLowerCase() : "";
      if (!bisuEmailPattern.test(email)) return jsonResponse({ error: "Enter a BISU school email address." }, 400);

      let existingUserId: string | null = null;
      for (let page = 1; ; page += 1) {
        const { data, error } = await service.auth.admin.listUsers({ page, perPage: 1000 });
        if (error) throw error;
        const matchedUser = data.users.find(authUser => authUser.email?.toLowerCase() === email);
        if (matchedUser) {
          existingUserId = matchedUser.id;
          break;
        }
        if (data.users.length < 1000) break;
      }
      if (!existingUserId) return jsonResponse({ error: "No existing account was found for this email. Create the sub-admin account first." }, 404);

      const { data: existingRole, error: existingRoleError } = await service
        .from("admin_users")
        .select("id,role")
        .eq("organization_id", organization.id)
        .eq("user_id", existingUserId)
        .maybeSingle();
      if (existingRoleError) throw existingRoleError;
      if (existingRole?.role === "sub_admin") {
        return jsonResponse({ restored: false, alreadyActive: true, email });
      }
      if (existingRole && existingRole.role !== "revoked_sub_admin") {
        return jsonResponse({ error: "This account already has another administrator role in this organization." }, 409);
      }

      if (existingRole) {
        const { data: restoredRole, error: restoreError } = await service
          .from("admin_users")
          .update({ role: "sub_admin" })
          .eq("id", existingRole.id)
          .eq("role", "revoked_sub_admin")
          .select("id")
          .maybeSingle();
        if (restoreError) throw restoreError;
        if (!restoredRole) return jsonResponse({ error: "This account's access changed. Refresh the list and try again." }, 409);
      } else {
        const { error: restoreError } = await service.from("admin_users").insert({
          organization_id: organization.id,
          user_id: existingUserId,
          role: "sub_admin"
        });
        if (restoreError) throw restoreError;
      }
      return jsonResponse({ restored: true, email });
    }

    const email = typeof requestBody.email === "string" ? requestBody.email.trim().toLowerCase() : "";
    const password = typeof requestBody.password === "string" ? requestBody.password : "";
    if (!bisuEmailPattern.test(email)) return jsonResponse({ error: "Enter a BISU school email address." }, 400);
    if (password.length < 12 || password.length > 128) {
      return jsonResponse({ error: "Passwords must be between 12 and 128 characters." }, 400);
    }

    const { data: userResult, error: createUserError } = await service.auth.admin.createUser({
      email,
      password,
      email_confirm: true
    });
    if (createUserError || !userResult.user) {
      return jsonResponse({ error: "An account with this email may already exist. Use Restore access if it was previously revoked." }, 409);
    }

    const { error: roleInsertError } = await service.from("admin_users").insert({
      organization_id: organization.id,
      user_id: userResult.user.id,
      role: "sub_admin"
    });
    if (roleInsertError) {
      const { error: cleanupError } = await service.auth.admin.deleteUser(userResult.user.id);
      if (cleanupError) console.error("Could not clean up an unassigned sub-admin account.", cleanupError);
      console.error("Could not assign sub-admin role.", roleInsertError);
      return jsonResponse({ error: "The account could not be assigned to this organization." }, 500);
    }

    return jsonResponse({ created: true, email });
  } catch (error) {
    console.error("Sub-admin management failed.", error);
    return jsonResponse({ error: "Unable to manage sub-admin accounts right now." }, 500);
  }
});
