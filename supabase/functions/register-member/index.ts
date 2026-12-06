import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const body = await req.json();
    const allowed = ["full_name","first_name","middle_name","surname","student_id","school_email","program","year_level","section","scholarship_type","scholarship_other","organization","qr_token_hash","turnstile_token"];
    for (const key of allowed) if (body[key] !== undefined) body[key] = String(body[key]).trim();
    if (!body.full_name || !body.first_name || !body.surname || !body.student_id || !body.school_email || !body.program || !body.year_level || !body.organization || !body.qr_token_hash)
      return new Response(JSON.stringify({ error:"Missing required fields" }), { status:400, headers:{...corsHeaders,"Content-Type":"application/json"} });
    if (!/^[0-9]{6}$/.test(body.student_id)) throw new Error("Student ID looks invalid. Please check it and try again.");
    if (!/^[^\s@]+@bisu\.edu\.ph$/i.test(body.school_email)) throw new Error("Use an @bisu.edu.ph email address.");
    const normalizeNamePart = (value:string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
    const normalizedFirstName = normalizeNamePart(body.first_name);
    const normalizedMiddleName = normalizeNamePart(body.middle_name || "");
    const normalizedSurname = normalizeNamePart(body.surname);
    const normalizedFullName = normalizeNamePart(body.full_name);
    const normalizedEmailName = normalizeNamePart(body.school_email.split("@")[0]);
    const firstNameTokens = body.first_name.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().match(/[a-z0-9]+/g) || [];
    const surnameTokens = body.surname.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().match(/[a-z0-9]+/g) || [];
    const surnameInFirstName = surnameTokens.length > 0 &&
      surnameTokens.length <= firstNameTokens.length &&
      surnameTokens.every((token:string,index:number) =>
        firstNameTokens[firstNameTokens.length - surnameTokens.length + index] === token
      );
    if (surnameInFirstName) throw new Error("Please check your name fields.");
    if (!normalizedFirstName || !normalizedSurname ||
      normalizedFullName !== `${normalizedFirstName}${normalizedMiddleName}${normalizedSurname}`) {
      throw new Error("Please check your name and institutional email.");
    }
    if (normalizedEmailName !== `${normalizedFirstName}${normalizedSurname}`) {
      throw new Error("Please check your name and institutional email.");
    }
    if (!/^[a-f0-9]{64}$/.test(body.qr_token_hash)) throw new Error("Invalid QR token");

    const turnstileSecret = Deno.env.get("TURNSTILE_SECRET_KEY");
    if (turnstileSecret) {
      const ip = req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for") || "";
      const verify = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({secret:turnstileSecret,response:body.turnstile_token,remoteip:ip})
      }).then(r=>r.json());
      if (!verify.success) throw new Error("CAPTCHA verification failed");
    }

    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const ip = req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for") || "unknown";
    const { data: org, error: orgError } = await supabase.from("organizations").select("id,name,settings").eq("slug",body.organization).single();
    if (orgError || !org) throw new Error("Organization not found");
    const scholarshipOptions = ["ACEF","CHED","COSCHO","TZUCHI","BFAR","DOST","LGU","PTGEA","TES","TES-TDP","Others"];
    if (org.settings?.requireScholarship && !scholarshipOptions.includes(body.scholarship_type)) throw new Error("Select a valid scholarship type");
    if (body.scholarship_type === "Others" && !body.scholarship_other) throw new Error("Please specify the scholarship");
    if (body.scholarship_other && body.scholarship_other.length > 100) throw new Error("Scholarship details are too long");
    const programOptions = [
      "BS Elementary Education (BEEd)",
      "BS Secondary Education (BSEd), major in English",
      "BS Secondary Education (BSEd), major in Mathematics",
      "BS Computer Science (BSCS)",
      "BS Industrial Technology, major in Food Preparation Services Technology",
      "BS Industrial Technology, major in Electrical Technology",
      "BS Fisheries",
      "BS Midwifery*"
    ];
    if (body.organization === "scholar-circle" && !programOptions.includes(body.program)) throw new Error("Select a valid program");
    const program = body.organization === "confickers" ? "BS Computer Science (BSCS)" : body.program;

    const fifteenMinutesAgo = new Date(Date.now()-15*60*1000).toISOString();
    const { count } = await supabase.from("registration_attempts").select("id",{count:"exact",head:true}).eq("ip_identifier",ip).gte("created_at",fifteenMinutesAgo);
    if ((count || 0) >= 10) throw new Error("Too many registration attempts. Please try again later.");
    await supabase.from("registration_attempts").insert({organization_id:org.id,ip_identifier:ip,attempt_status:"submitted"});

    const payload = {
      organization_id:org.id,
      full_name:body.full_name,
      student_id:body.student_id,
      school_email:body.school_email.toLowerCase(),
      college:body.organization==="confickers"?"Computer Science":program,
      program,
      year_level:body.year_level,
      section:body.section || "",
      scholarship_type:body.organization==="scholar-circle"?body.scholarship_type:null,
      scholarship_other:body.organization==="scholar-circle" && body.scholarship_type==="Others"?body.scholarship_other:null,
      qr_token_hash:body.qr_token_hash
    };
    const { data, error } = await supabase.from("members").insert(payload).select("id,full_name").single();
    if (error) {
      if (error.code==="23505") {
        return new Response(JSON.stringify({
          code:"duplicate_member",
          error:"You're already registered with this organization using that Student ID or email. No duplicate registration was created. Use your existing QR pass."
        }), {status:409,headers:{...corsHeaders,"Content-Type":"application/json"}});
      }
      throw error;
    }
    return new Response(JSON.stringify(data), {headers:{...corsHeaders,"Content-Type":"application/json"}});
  } catch (error) {
    return new Response(JSON.stringify({ error:error.message || "Registration failed" }), {status:400,headers:{...corsHeaders,"Content-Type":"application/json"}});
  }
});
