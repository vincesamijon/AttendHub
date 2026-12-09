(function initializeAttendHub() {
if (window.__attendHubInitialized) return;
window.__attendHubInitialized = true;

const organizations = {
  "scholar-circle": { name: "Scholars' Circle", slug: "scholar-circle" },
  confickers: { name: "Confickers", slug: "confickers" }
};
const scholarPrograms = [
  "BS Elementary Education (BEEd)",
  "BS Secondary Education (BSEd), major in English",
  "BS Secondary Education (BSEd), major in Mathematics",
  "BS Computer Science (BSCS)",
  "BS Industrial Technology, major in Food Preparation Services Technology",
  "BS Industrial Technology, major in Electrical Technology",
  "BS Fisheries",
  "BS Midwifery*"
];
const confickersProgram = "BS Computer Science (BSCS)";

const config = window.ATTENDHUB_CONFIG || {};
const supabase = config.supabaseUrl && config.supabaseAnonKey && window.supabase
  ? window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey)
  : null;

function configurationStatus() {
  if (!window.supabase) {
    return "The Supabase browser library did not load. Check your internet connection or CDN access.";
  }
  if (!config.supabaseUrl || !config.supabaseAnonKey) {
    return "Supabase project settings are missing.";
  }
  return "";
}

let registrationTurnstile = null;
let activeOrg = "scholar-circle";
let activeOrganization = null;
let adminOrganizations = [];
let adminLoginHasSession = false;
const qs = (selector, scope = document) => scope.querySelector(selector);
const qsa = (selector, scope = document) => [...scope.querySelectorAll(selector)];
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function scrollToId(id) {
  const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  document.getElementById(id)?.scrollIntoView({ behavior, block: "start" });
}

if ("IntersectionObserver" in window && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const revealObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add("is-visible");
      revealObserver.unobserve(entry.target);
    }
  }, { threshold: 0.12, rootMargin: "0px 0px -36px 0px" });
  qsa(".section-heading, .organization-card, .form-layout, .qr-recovery-layout, .attendance-layout, .about-copy, .developer-card")
    .forEach(element => {
      element.classList.add("scroll-reveal");
      revealObserver.observe(element);
    });
}

function setOrganization(slug) {
  if (!organizations[slug]) return;
  activeOrg = slug;
  qs("#organizationSelect").value = slug;
  qs("#registrationForm input[name='organization']").value = slug;
  qs("#selectedOrgName").textContent = organizations[slug].name;
  qs(".scholarship-field").hidden = slug !== "scholar-circle";
  qs("#scholarshipType").required = slug === "scholar-circle";
  if (slug !== "scholar-circle") {
    qs("#scholarshipType").value = "";
    qs("#scholarshipOther").value = "";
  }
  updateScholarshipOther();
  const programSelect = qs("#program");
  programSelect.replaceChildren(new Option(
    slug === "confickers" ? confickersProgram : "Select program",
    slug === "confickers" ? confickersProgram : ""
  ));
  const programOptions = slug === "confickers" ? [confickersProgram] : scholarPrograms;
  for (const program of programOptions) {
    if (slug === "confickers") continue;
    programSelect.add(new Option(program, program));
  }
  programSelect.value = slug === "confickers" ? confickersProgram : "";
  qs("#programHint").textContent = slug === "confickers"
    ? `Confickers members are registered in ${confickersProgram}.`
    : "";
}

function updateScholarshipOther() {
  const isOther = activeOrg === "scholar-circle" && qs("#scholarshipType").value === "Others";
  qs("#scholarshipOtherField").hidden = !isOther;
  qs("#scholarshipOther").required = isOther;
  if (!isOther) qs("#scholarshipOther").value = "";
}

qsa("[data-scroll]").forEach(button => button.addEventListener("click", () => scrollToId(button.dataset.scroll)));
const scholarAttendanceNoticeModal = qs("#scholarAttendanceNoticeModal");
let scholarNoticeReturnFocus = null;
function closeScholarAttendanceNotice() {
  scholarAttendanceNoticeModal.hidden = true;
  if (scholarNoticeReturnFocus) scholarNoticeReturnFocus.focus();
}
qsa("[data-action='register']").forEach(button => button.addEventListener("click", () => {
  if (button.dataset.org === "scholar-circle") {
    scholarNoticeReturnFocus = button;
    scholarAttendanceNoticeModal.hidden = false;
    qs("#closeScholarAttendanceNotice").focus();
    return;
  }
  setOrganization(button.dataset.org);
  qs("#register").hidden = false;
  scrollToId("register");
}));

qs(".menu-toggle").addEventListener("click", event => {
  const open = qs(".nav-links").classList.toggle("open");
  event.currentTarget.setAttribute("aria-expanded", String(open));
});
qsa(".nav-links a").forEach(link => link.addEventListener("click", () => {
  if (link.hash === "#register") qs("#register").hidden = false;
  qsa(".nav-links a").forEach(item => item.classList.remove("active"));
  link.classList.add("active");
  qs(".nav-links").classList.remove("open");
}));
qs("#organizationSelect").addEventListener("change", event => setOrganization(event.target.value));
qs("#closeScholarAttendanceNotice").addEventListener("click", closeScholarAttendanceNotice);
scholarAttendanceNoticeModal.addEventListener("click", event => {
  if (event.target === scholarAttendanceNoticeModal) closeScholarAttendanceNotice();
});
qs("#scholarshipType").addEventListener("change", updateScholarshipOther);
const registrationForm = qs("#registrationForm");
const schoolEmailInput = qs("#schoolEmail");
const memberNameInputs = [qs("#firstName"), qs("#middleName"), qs("#surname")];
function formatMemberNameInput(input) {
  input.value = input.value.trim().toLowerCase()
    .replace(/(^|[\s'-])(\p{L})/gu, (_, separator, letter) => `${separator}${letter.toUpperCase()}`);
}
memberNameInputs.forEach(input => input.addEventListener("blur", () => formatMemberNameInput(input)));
const bisuEmailPattern = /^[^\s@]+@bisu\.edu\.ph$/i;
function normalizeEmailNamePart(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}
function schoolEmailMatchesName(email, firstName, surname) {
  const emailName = normalizeEmailNamePart(String(email || "").split("@")[0]);
  const expectedName = `${normalizeEmailNamePart(firstName)}${normalizeEmailNamePart(surname)}`;
  return Boolean(expectedName) && emailName === expectedName;
}
function firstNameContainsSurname(firstName, surname) {
  const normalizeTokens = value => String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .match(/[a-z0-9]+/g) || [];
  const firstNameTokens = normalizeTokens(firstName);
  const surnameTokens = normalizeTokens(surname);
  if (!surnameTokens.length || surnameTokens.length > firstNameTokens.length) return false;
  return surnameTokens.every((token, index) =>
    firstNameTokens[firstNameTokens.length - surnameTokens.length + index] === token
  );
}
function validateSchoolEmail() {
  const email = schoolEmailInput.value.trim();
  const validEmailFormat = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  schoolEmailInput.setCustomValidity(
    email && validEmailFormat && !bisuEmailPattern.test(email)
      ? "Use an @bisu.edu.ph email address."
      : ""
  );
}
schoolEmailInput.addEventListener("input", validateSchoolEmail);
schoolEmailInput.addEventListener("change", validateSchoolEmail);
registrationForm.addEventListener("invalid", event => {
  registrationForm.classList.add("attempted");
  const studentId = qs("#studentId");
  registrationMessage(
    studentId.value && !studentId.validity.valid
      ? "Student ID looks invalid. Please check it and try again."
      : schoolEmailInput.validity.customError
        ? schoolEmailInput.validationMessage
      : "Please complete all required fields and check your email format.",
    "error"
  );
}, true);
qs("#studentId").addEventListener("input", event => {
  event.currentTarget.setCustomValidity(
    event.currentTarget.value && !/^[0-9]{6}$/.test(event.currentTarget.value)
      ? "Student ID looks invalid. Please check it and try again."
      : ""
  );
});
registrationForm.addEventListener("input", () => {
  if (registrationForm.checkValidity()) registrationMessage("", "");
});
registrationForm.addEventListener("change", () => {
  if (registrationForm.checkValidity()) registrationMessage("", "");
});

function renderTurnstile() {
  if (!config.turnstileSiteKey || !window.turnstile) return;
  registrationTurnstile = window.turnstile.render("#turnstileRegistration", {
    sitekey: config.turnstileSiteKey,
    theme: "light"
  });
}

function registrationMessage(text, type = "") {
  const node = qs("#registrationMessage");
  node.textContent = text;
  node.className = `form-message ${type}`;
}

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return [...bytes].map(byte => byte.toString(16).padStart(2, "0")).join("");
}
async function sha256(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

function createQrPassCard(qrCanvas, memberName, organizationName) {
  const card = document.createElement("canvas");
  card.width = 480;
  card.height = 600;
  const context = card.getContext("2d");
  if (!context) throw new Error("Unable to create the QR pass image.");

  context.fillStyle = "#0B1F3A";
  context.fillRect(0, 0, card.width, card.height);
  context.strokeStyle = "#D4AF37";
  context.lineWidth = 10;
  context.strokeRect(5, 5, card.width - 10, card.height - 10);
  context.fillStyle = "#FFFFFF";
  context.fillRect(18, 18, 444, 564);
  context.fillStyle = "#0B1F3A";
  context.fillRect(18, 18, 444, 108);

  context.textAlign = "center";
  context.fillStyle = "#F2D675";
  context.font = "bold 30px Arial";
  context.fillText("AttendHub", 240, 61);
  context.fillStyle = "#FFFFFF";
  context.font = "bold 13px Arial";
  context.fillText("MEMBER QR PASS", 240, 96);

  context.fillStyle = "#FFFFFF";
  context.fillRect(99, 140, 282, 282);
  context.strokeStyle = "#D4AF37";
  context.lineWidth = 3;
  context.strokeRect(99, 140, 282, 282);
  context.drawImage(qrCanvas, 102, 143, 276, 276);

  const centeredText = (text, y, size, weight) => {
    context.fillStyle = "#0B1F3A";
    context.font = `${weight} ${size}px Arial`;
    while (context.measureText(text).width > 410 && size > 14) {
      size -= 1;
      context.font = `${weight} ${size}px Arial`;
    }
    context.fillText(text, 240, y, 410);
  };
  centeredText(memberName, 460, 23, "bold");
  centeredText(organizationName, 505, 17, "600");
  context.fillStyle = "#173F73";
  context.fillRect(18, 548, 444, 34);
  context.fillStyle = "#F2D675";
  context.font = "12px Arial";
  context.fillText("One Platform. Every Organization. Every Attendance.", 240, 570, 420);
  card.setAttribute("role", "img");
  card.setAttribute("aria-label", `AttendHub QR pass for ${memberName}, ${organizationName}`);
  return card;
}

function createQrPassImage(token, memberName, organizationName) {
  if (!window.QRCode) throw new Error("The QR library did not load. Refresh the page and try again.");
  const qrSource = document.createElement("div");
  new window.QRCode(qrSource, {
    text: token,
    width: 280,
    height: 280,
    colorDark: "#0B1F3A",
    colorLight: "#FFFFFF",
    correctLevel: window.QRCode.CorrectLevel.M
  });
  const qrCanvas = qrSource.querySelector("canvas");
  if (!qrCanvas) throw new Error("Unable to create the QR code.");
  return createQrPassCard(qrCanvas, memberName, organizationName);
}

function bindQrPassDownload(imageData, organizationSlug, downloadButton, downloadMessage) {
  downloadMessage.textContent = "";
  downloadMessage.hidden = true;
  downloadMessage.className = "form-message";
  downloadButton.onclick = () => {
    const link = document.createElement("a");
    const filename = `attendhub-${organizationSlug}-qr-pass.png`;
    link.download = filename;
    link.href = imageData;
    link.click();
    downloadMessage.textContent = `QR pass download started (${filename}). Check your Downloads folder.`;
    downloadMessage.className = "form-message success";
    downloadMessage.hidden = false;
  };
}

async function showQr(memberName, token, organizationName) {
  const section = qs("#qrResult");
  section.hidden = false;
  qs("#qrMemberName").textContent = memberName;
  const container = qs("#qrCode");
  container.innerHTML = "";
  const card = createQrPassImage(token, memberName, organizationName);
  container.append(card);
  const imageData = card.toDataURL("image/png");
  bindQrPassDownload(
    imageData,
    activeOrg,
    qs("#downloadQr"),
    qs("#qrDownloadMessage")
  );
  scrollToId("qrResult");
}

qs("#registrationForm").addEventListener("submit", async event => {
  event.preventDefault();
  const formElement = event.currentTarget;
  const button = qs("#registerButton");
  button.disabled = true;
  registrationMessage("Submitting registration...", "");
  if (!supabase) {
    registrationMessage(configurationStatus() || "Supabase is not available.", "error");
    button.disabled = false;
    return;
  }
  memberNameInputs.forEach(formatMemberNameInput);
  const form = new FormData(formElement);
  const firstName = String(form.get("first_name") || "").trim();
  const middleName = String(form.get("middle_name") || "").trim();
  const surname = String(form.get("surname") || "").trim();
  const fullName = [firstName, middleName, surname].filter(Boolean).join(" ");
  if (firstNameContainsSurname(firstName, surname)) {
    registrationMessage("Please check your name fields.", "error");
    qs("#firstName").focus();
    button.disabled = false;
    return;
  }
  if (fullName.length > 120) {
    registrationMessage("Name is too long. Please check the entered name.", "error");
    button.disabled = false;
    return;
  }
  const schoolEmail = String(form.get("school_email")).trim().toLowerCase();
  if (!bisuEmailPattern.test(schoolEmail)) {
    registrationMessage("Use an @bisu.edu.ph email address.", "error");
    button.disabled = false;
    return;
  }
  if (!schoolEmailMatchesName(schoolEmail, firstName, surname)) {
    registrationMessage("Please check your name and institutional email.", "error");
    schoolEmailInput.focus();
    button.disabled = false;
    return;
  }
  const turnstileToken = config.turnstileSiteKey && window.turnstile
    ? window.turnstile.getResponse(registrationTurnstile)
    : null;
  if (config.turnstileSiteKey && !turnstileToken) {
    registrationMessage("Complete the CAPTCHA verification.", "error");
    button.disabled = false;
    return;
  }
  const token = randomToken();
  const tokenHash = await sha256(token);
  const payload = Object.fromEntries(form.entries());
  payload.full_name = fullName;
  payload.first_name = firstName;
  payload.middle_name = middleName;
  payload.surname = surname;
  payload.school_email = schoolEmail;
  payload.qr_token_hash = tokenHash;
  payload.turnstile_token = turnstileToken;
  const { data, error } = await supabase.functions.invoke("register-member", { body: payload });
  if (error || data?.error) {
    let responseError = data?.error;
    let responseCode = data?.code;
    if (error?.context && typeof error.context.clone === "function") {
      try {
        const responseBody = await error.context.clone().json();
        responseError = responseBody?.error || responseError;
        responseCode = responseBody?.code || responseCode;
      } catch {
        responseError = error.message || responseError;
      }
    }
    if (responseCode === "duplicate_member" || error?.context?.status === 409) {
      registrationMessage(
        responseError || "You're already registered with this organization. No duplicate registration was created.",
        "warning"
      );
    } else {
      const missingFunction = error?.context?.status === 404;
      registrationMessage(
        missingFunction
          ? "Registration service unavailable: deploy the register-member Supabase Edge Function."
          : responseError || error?.message || "Registration could not be completed.",
        "error"
      );
    }
  } else {
    try {
      registrationMessage("Registration saved successfully.", "success");
      await showQr(data.full_name, token, organizations[activeOrg].name);
      formElement.reset();
      setOrganization(activeOrg);
    } catch (qrError) {
      registrationMessage(`Registration was saved, but the QR display failed: ${qrError.message}`, "error");
    }
  }
  button.disabled = false;
});

qs("#attendanceForm").addEventListener("submit", async event => {
  event.preventDefault();
  const result = qs("#attendanceResult");
  result.hidden = false;
  if (!supabase) {
    result.innerHTML = `<div class="scan-result error">Supabase is not configured. Add project settings in js/config.js.</div>`;
    return;
  }
  const identifier = qs("#trackIdentifier").value.trim();
  const isEmail = identifier.includes("@");
  if (isEmail ? !/^[^\s@]+@bisu\.edu\.ph$/i.test(identifier) : !/^[0-9]{6}$/.test(identifier)) {
    result.innerHTML = `<div class="scan-result error">Enter a valid Student ID or @bisu.edu.ph email address.</div>`;
    return;
  }
  const lookupIdentifier = isEmail ? identifier.toLowerCase() : identifier;
  const org = qs("#trackOrg").value;
  result.innerHTML = `<div class="scan-result">Looking up attendance records...</div>`;
  let data;
  let error;
  try {
    ({ data, error } = await supabase.functions.invoke("lookup-attendance", {
      body:{ identifier:lookupIdentifier, organization_slug:org }
    }));
  } catch (requestError) {
    const message = requestError instanceof Error
      ? requestError.message
      : "Unable to contact the attendance lookup service.";
    result.innerHTML = `<div class="scan-result error">${escapeHtml(message)}</div>`;
    return;
  }
  if (error) {
    let responseError = error.message || "Attendance records could not be loaded.";
    if (error.context && typeof error.context.clone === "function") {
      try {
        const responseBody = await error.context.clone().json();
        if (responseBody?.error) responseError = responseBody.error;
      } catch (parseError) {
        console.error("Could not read attendance lookup error response:", parseError);
      }
    }
    if (responseError === "No matching member was found in the selected organization.") {
      result.innerHTML = `<div class="scan-result warning">No member with this Student ID or email is registered with ${escapeHtml(organizations[org]?.name || "the selected organization")}, so there are no attendance records to show.</div>`;
    } else {
      result.innerHTML = `<div class="scan-result error">${escapeHtml(responseError)}</div>`;
    }
    return;
  }
  if (!data?.member) {
    result.innerHTML = `<div class="scan-result error">Attendance records could not be loaded.</div>`;
    return;
  }
  const member = data.member;
  const records = data.attendance || [];
  result.innerHTML = `
    <h3>${escapeHtml(member.full_name)}</h3>
    <p><strong>Student ID:</strong> ${escapeHtml(member.student_id)} &nbsp; <strong>Organization:</strong> ${escapeHtml(organizations[org]?.name || member.organization_name)}</p>
    <p><strong>Attendance records:</strong> ${records.length}</p>
    ${records.length ? `<table class="history-table"><thead><tr><th>Event</th><th>Date</th><th>Session</th><th>Status</th></tr></thead><tbody>${records.map(row => `<tr><td>${escapeHtml(row.event_name)}</td><td data-label="Date">${escapeHtml(row.event_date)}</td><td data-label="Session">${escapeHtml(row.attendance_type === "exit" ? "Exit" : "Entrance")}</td><td data-label="Status">${escapeHtml(row.status)}</td></tr>`).join("")}</tbody></table>` : "<p>No attendance records yet.</p>"}`;
});

const qrRecoveryForm = qs("#qrRecoveryForm");
const clearQrRecoveryPass = () => {
  qs("#qrRecoveryResult").hidden = true;
  qs("#qrRecoveryCode").replaceChildren();
  qs("#qrRecoveryMemberName").textContent = "";
  qs("#qrRecoveryDownloadMessage").textContent = "";
  qs("#qrRecoveryDownloadMessage").hidden = true;
  qs("#qrRecoveryDownloadMessage").className = "form-message";
  qs("#qrRecoveryMessage").textContent = "";
  qs("#qrRecoveryMessage").className = "form-message";
};
qs("#qrRecoveryStudentId").addEventListener("input", clearQrRecoveryPass);
qs("#qrRecoveryOrganization").addEventListener("change", clearQrRecoveryPass);
qrRecoveryForm.addEventListener("submit", async event => {
  event.preventDefault();
  const button = qs("#qrRecoveryButton");
  const message = qs("#qrRecoveryMessage");
  const result = qs("#qrRecoveryResult");
  const organizationSlug = qs("#qrRecoveryOrganization").value;
  const studentId = qs("#qrRecoveryStudentId").value.trim();
  message.textContent = "Requesting a replacement QR pass...";
  message.className = "form-message";
  button.disabled = true;
  button.textContent = "Requesting...";

  try {
    if (!supabase) throw new Error(configurationStatus() || "Supabase is not configured.");
    if (!/^[0-9]{6}$/.test(studentId)) throw new Error("Enter a valid six-digit Student ID.");
    if (!window.QRCode) throw new Error("The QR library did not load. Refresh the page and try again.");
    const { data, error } = await supabase.functions.invoke("reissue-member-qr", {
      body: { organization_slug: organizationSlug, student_id: studentId }
    });
    if (error) throw new Error(error.message || "Unable to request a QR pass.");
    if (data?.error) throw new Error(data.error);
    if (!data?.qr_token || !data.member) {
      message.textContent = data?.message || "A QR pass could not be issued. Check your Student ID or try again tomorrow.";
      message.className = "form-message warning";
      return;
    }

    const member = data.member;
    qs("#qrRecoveryMemberName").textContent = member.full_name;
    const card = createQrPassImage(data.qr_token, member.full_name, organizations[organizationSlug].name);
    qs("#qrRecoveryCode").replaceChildren(card);
    bindQrPassDownload(
      card.toDataURL("image/png"),
      organizationSlug,
      qs("#downloadRecoveredQr"),
      qs("#qrRecoveryDownloadMessage")
    );
    result.hidden = false;
    message.textContent = "Replacement issued. Your previous QR pass is no longer valid.";
    message.className = "form-message success";
    result.scrollIntoView({ behavior: "smooth", block: "center" });
  } catch (error) {
    message.textContent = error.message || "Unable to request a QR pass.";
    message.className = "form-message error";
  } finally {
    button.disabled = false;
    button.textContent = "Request replacement QR";
  }
});

const adminModal = qs("#adminLoginModal");
async function loadAdminOrganizations() {
  const select = qs("#adminOrganizationSelect");
  select.disabled = true;
  select.replaceChildren(new Option("Loading organizations...", ""));
  const { data, error } = await supabase.from("organizations").select("id,name,slug").order("name");
  if (error) {
    select.replaceChildren(new Option("Unable to load organizations", ""));
    qs("#adminLoginMessage").textContent = "Could not load organizations. Please try again.";
    qs("#adminLoginMessage").className = "form-message error";
    return false;
  }
  adminOrganizations = (data || []).map(organization => ({
    ...organization,
    name: organizations[organization.slug]?.name || organization.name
  }));
  select.replaceChildren(new Option("Choose organization", ""));
  for (const organization of adminOrganizations) {
    select.add(new Option(organization.name, organization.slug));
  }
  select.disabled = adminOrganizations.length === 0;
  return adminOrganizations.length > 0;
}

async function prepareAdminLogin() {
  adminModal.hidden = false;
  qs("#adminLoginMessage").textContent = "";
  if (!supabase) {
    showAdminLoginError(configurationStatus() || "Supabase is not configured.");
    return;
  }
  const { data } = supabase ? await supabase.auth.getSession() : { data: { session: null } };
  adminLoginHasSession = Boolean(data.session);
  const credentials = qs("#adminCredentials");
  credentials.hidden = adminLoginHasSession;
  qsa("input", credentials).forEach(input => input.disabled = adminLoginHasSession);
  qs("#adminLoginSubmit").textContent = adminLoginHasSession ? "Continue" : "Sign in";
  await loadAdminOrganizations();
}

function showAdminLoginError(message) {
  const node = qs("#adminLoginMessage");
  node.textContent = message;
  node.className = "form-message error";
}

async function enterAdmin(organization) {
  activeOrganization = organization;
  localStorage.setItem("attendhub_admin_org_slug", organization.slug);
  qs("#adminOrgLabel").textContent = `${organization.name}${organization.role === "sub_admin" ? " sub-admin" : ""} access`;
  qs("[data-admin-view='subadmins']").hidden = !["organization_admin", "platform_admin"].includes(organization.role);
  document.body.classList.toggle("sub-admin-mode", organization.role === "sub_admin");
  adminModal.hidden = true;
  document.body.classList.add("admin-mode");
  qs("#admin").hidden = false;
  qsa("main > section:not(#admin)").forEach(section => section.hidden = true);
  scrollToId("admin");
  await loadAdminView("overview");
}

async function authorizeAdminOrganization(userId, slug) {
  const organization = adminOrganizations.find(item => item.slug === slug);
  if (!organization) return null;
  const { data: roles, error } = await supabase
    .from("admin_users")
    .select("organization_id,role")
    .eq("user_id", userId);
  if (error) throw error;
  const userRoles = roles || [];
  const accessRole = userRoles.find(role => role.role === "platform_admin")
    || userRoles.find(role =>
      role.organization_id === organization.id &&
      ["organization_admin", "officer", "sub_admin"].includes(role.role)
    );
  return accessRole ? { ...organization, role: accessRole.role } : null;
}

qs("#adminLoginButton").addEventListener("click", prepareAdminLogin);
qs(".modal-close").addEventListener("click", () => adminModal.hidden = true);
adminModal.addEventListener("click", event => { if (event.target === adminModal) adminModal.hidden = true; });
qs("#adminLoginForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (!supabase) {
    showAdminLoginError(configurationStatus() || "Supabase is not configured.");
    return;
  }
  try {
    let user;
    if (adminLoginHasSession) {
      const { data, error } = await supabase.auth.getUser();
      if (error || !data.user) throw new Error("Your session expired. Sign in again.");
      user = data.user;
    } else {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: qs("#adminEmail").value.trim(),
        password: qs("#adminPassword").value
      });
      if (error || !data.user) throw new Error("Invalid administrator credentials.");
      user = data.user;
    }

    if (!adminOrganizations.length && !(await loadAdminOrganizations())) {
      throw new Error("Could not load organizations. Please try again.");
    }
    const organization = await authorizeAdminOrganization(
      user.id,
      qs("#adminOrganizationSelect").value
    );
    if (!organization) {
      await supabase.auth.signOut();
      localStorage.removeItem("attendhub_admin_org_slug");
      adminLoginHasSession = false;
      qs("#adminCredentials").hidden = false;
      qsa("input", qs("#adminCredentials")).forEach(input => input.disabled = false);
      qs("#adminLoginSubmit").textContent = "Sign in";
      throw new Error("This account is not authorized to manage that organization.");
    }
    await enterAdmin(organization);
  } catch (error) {
    showAdminLoginError(error.message || "Unable to sign in.");
  }
});
qs("#signOut").addEventListener("click", async () => {
  if (supabase) await supabase.auth.signOut();
  localStorage.removeItem("attendhub_admin_org_slug");
  location.reload();
});
const adminSidebar = qs(".admin-sidebar");
const adminMenuToggle = qs("#adminMenuToggle");
const setAdminMenuOpen = isOpen => {
  adminSidebar.classList.toggle("menu-open", isOpen);
  adminMenuToggle.setAttribute("aria-expanded", String(isOpen));
  adminMenuToggle.setAttribute("aria-label", isOpen ? "Close admin menu" : "Open admin menu");
};
adminMenuToggle.addEventListener("click", () => {
  setAdminMenuOpen(adminMenuToggle.getAttribute("aria-expanded") !== "true");
});
qsa("[data-admin-view]").forEach(button => button.addEventListener("click", () => {
  setAdminMenuOpen(false);
  loadAdminView(button.dataset.adminView);
}));
document.addEventListener("click", event => {
  if (window.matchMedia("(max-width: 760px)").matches && !adminSidebar.contains(event.target)) {
    setAdminMenuOpen(false);
  }
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    setAdminMenuOpen(false);
    if (!scholarAttendanceNoticeModal.hidden) closeScholarAttendanceNotice();
  }
});

async function supabaseQuery(table, options = {}) {
  if (!activeOrganization) throw new Error("Choose an organization before viewing admin data.");
  let query = supabase.from(table).select(options.select || "*");
  query = query.eq("organization_id", activeOrganization.id);
  if (options.limit) query = query.limit(options.limit);
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

function memberLastName(fullName) {
  const normalizedName = String(fullName || "").trim();
  const surnamePart = normalizedName.includes(",")
    ? normalizedName.split(",")[0].trim()
    : normalizedName;
  return surnamePart.split(/\s+/).filter(Boolean).pop() || "";
}

function manilaDateTimeToIso(value) {
  const date = new Date(`${value}:00+08:00`);
  if (Number.isNaN(date.getTime())) throw new Error("Enter a valid event date and time.");
  return date.toISOString();
}

function isoToManilaDateTimeInput(value) {
  if (!value) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone:"Asia/Manila",
    year:"numeric",
    month:"2-digit",
    day:"2-digit",
    hour:"2-digit",
    minute:"2-digit",
    hourCycle:"h23"
  }).formatToParts(new Date(value)).reduce((result, part) => {
    result[part.type] = part.value;
    return result;
  }, {});
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

function isoToManilaTimeInput(value) {
  return isoToManilaDateTimeInput(value).split("T")[1] || "";
}

function formatManilaDateTime(value) {
  if (!value) return "Schedule needed";
  return new Intl.DateTimeFormat("en-PH", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Manila"
  }).format(new Date(value));
}

function getEventStatus(event) {
  if (event.status === "cancelled") return "Cancelled";
  if (!event.event_start_at || !event.event_end_at) return "Schedule needed";
  const now = Date.now();
  if (now < Date.parse(event.event_start_at)) return "Upcoming";
  if (now <= Date.parse(event.event_end_at)) return "Active";
  return "Completed";
}

function getOpenAttendanceSessions(events, now = Date.now()) {
  return events.flatMap(event => {
    if (event.status === "cancelled") return [];
    const entranceOpens = Date.parse(event.entrance_opens_at);
    const entranceCloses = Date.parse(event.entrance_closes_at);
    const exitOpens = Date.parse(event.exit_opens_at);
    const exitCloses = Date.parse(event.exit_closes_at);
    if (![entranceOpens, entranceCloses, exitOpens, exitCloses].every(Number.isFinite)) return [];
    const sessions = [];
    if (now >= entranceOpens && now < entranceCloses) sessions.push({ event, type:"entrance" });
    if (now >= exitOpens && now < exitCloses) sessions.push({ event, type:"exit" });
    return sessions;
  });
}

function renderEventAttendanceChart(event, members, attendance) {
  const memberIds = new Set(members.map(member => member.id));
  const presentMemberIds = new Set(attendance
    .filter(record =>
      record.event_id === event.id &&
      record.attendance_type === "entrance" &&
      (record.status === "present" || record.status === "late") &&
      memberIds.has(record.member_id)
    )
    .map(record => record.member_id));
  const total = members.length;
  const present = presentMemberIds.size;
  const notPresent = total - present;
  const eventStart = Date.parse(event.event_start_at);
  const attendanceFinalized = Number.isFinite(eventStart) && Date.now() >= eventStart;
  const maxValue = Math.max(total, 1);
  const rows = [
    { label: "Total members", value: total, className: "total" },
    { label: "Present", value: present, className: "present" },
    {
      label: attendanceFinalized ? "Absent" : "Not yet scanned",
      value: notPresent,
      className: attendanceFinalized ? "absent" : "pending"
    }
  ];

  return `
    <div class="overview-attendance-chart" role="group" aria-label="Attendance for ${escapeHtml(event.event_name)}">
      ${rows.map(row => `
        <div class="overview-chart-row">
          <div class="overview-chart-label"><span>${row.label}</span><strong>${row.value}</strong></div>
          <div class="overview-chart-track" role="img" aria-label="${row.label}: ${row.value} members">
            <span class="overview-chart-bar ${row.className}" style="width:${Math.round(row.value / maxValue * 100)}%"></span>
          </div>
        </div>
      `).join("")}
    </div>
    <p class="overview-attendance-caption">${attendanceFinalized
      ? `${present} of ${total} members were recorded at the entrance for this event.`
      : `${notPresent} of ${total} members have not scanned yet. Absences are determined when the event starts.`}</p>
  `;
}

function formatReportTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-PH", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Manila"
  }).format(date);
}

function getReportYearAndSection(member) {
  const yearLevel = String(member.year_level || "").trim();
  const yearAndBlock = /^([1-9])([A-Za-z])$/.exec(yearLevel);
  const yearNumber = yearAndBlock ? Number(yearAndBlock[1]) : 0;
  const ordinal = yearNumber === 1 ? "st" : yearNumber === 2 ? "nd" : yearNumber === 3 ? "rd" : "th";
  return {
    year: yearAndBlock ? `${yearNumber}${ordinal} Year` : yearLevel || "—",
    section: String(member.section || (yearAndBlock ? yearAndBlock[2] : "")).trim() || "—"
  };
}

function getEventReportGroups(eventId, members, attendance, organizationSlug) {
  const membersById = new Map(members.map(member => [member.id, member]));
  const attendanceByMember = new Map();
  for (const record of attendance) {
    if (record.event_id !== eventId) continue;
    const records = attendanceByMember.get(record.member_id) || {};
    if (record.attendance_type === "entrance") records.entrance = record;
    if (record.attendance_type === "exit") records.exit = record;
    attendanceByMember.set(record.member_id, records);
  }

  const groups = new Map();
  for (const [memberId, records] of attendanceByMember) {
    const member = membersById.get(memberId);
    if (!member || !records.entrance || !["present", "late"].includes(records.entrance.status)) continue;
    const scholarship = member.scholarship_type
      || (organizationSlug === "confickers" ? "Non-scholarship members" : "Unspecified scholarship");
    const group = groups.get(scholarship) || [];
    group.push({
      member,
      timeIn: formatReportTime(records.entrance.attendance_timestamp),
      timeOut: formatReportTime(records.exit?.attendance_timestamp)
    });
    groups.set(scholarship, group);
  }

  return [...groups.entries()]
    .sort(([first], [second]) => first.localeCompare(second, undefined, { sensitivity: "base" }))
    .map(([scholarship, attendees]) => ({
      scholarship,
      attendees: attendees.sort((first, second) =>
        memberLastName(first.member.full_name).localeCompare(memberLastName(second.member.full_name), undefined, { sensitivity: "base" })
        || String(first.member.full_name || "").localeCompare(String(second.member.full_name || ""), undefined, { sensitivity: "base" })
      )
    }));
}

function getReportEventDetails(event, organizationName) {
  const eventDate = event.event_start_at
    ? new Date(event.event_start_at)
    : event.event_date
      ? new Date(`${event.event_date}T12:00:00+08:00`)
      : null;
  const dateLabel = eventDate && !Number.isNaN(eventDate.getTime())
    ? new Intl.DateTimeFormat("en-PH", { dateStyle: "long", timeZone: "Asia/Manila" }).format(eventDate)
    : "—";
  const officialTime = event.event_start_at && event.event_end_at
    ? `${formatReportTime(event.event_start_at)} – ${formatReportTime(event.event_end_at)}`
    : "—";
  const details = [
    ["Organization", organizationName || "—"],
    ["Event", event.event_name || "—"],
    ["Theme", event.event_theme || "—"],
    ["Date", dateLabel],
    ["Official time", officialTime],
    ["Venue", event.venue || "—"]
  ];
  if (event.guest_speaker) details.push(["Guest speaker", event.guest_speaker]);
  return details;
}

function renderReportPreview(event, groups, organizationName, searchTerm = "") {
  const details = getReportEventDetails(event, organizationName);
  const normalizedSearch = searchTerm.trim().toLocaleLowerCase();
  const visibleGroups = groups
    .map(group => ({
      ...group,
      attendees: normalizedSearch
        ? group.attendees.filter(({ member }) =>
            `${member.full_name || ""} ${member.student_id || ""}`.toLocaleLowerCase().includes(normalizedSearch)
          )
        : group.attendees
    }))
    .filter(group => group.attendees.length);
  const attendeeCount = visibleGroups.reduce((total, group) => total + group.attendees.length, 0);
  const groupHtml = visibleGroups.length
    ? visibleGroups.map(group => `
        <section class="report-scholarship-group">
          <div class="report-scholarship-heading">
            <h4>${escapeHtml(group.scholarship)}</h4>
            <span>${group.attendees.length} ${group.attendees.length === 1 ? "member" : "members"}</span>
          </div>
          <div class="report-preview-table-wrap">
            <table class="report-preview-table">
              <thead><tr><th>Name</th><th>Program</th><th>Year</th><th>Section</th><th>Time in</th><th>Time out</th></tr></thead>
              <tbody>${group.attendees.map(({ member, timeIn, timeOut }) => {
                const yearAndSection = getReportYearAndSection(member);
                return `<tr>
                  <td>${escapeHtml(member.full_name || "—")}</td>
                  <td>${escapeHtml(member.program || "—")}</td>
                  <td>${escapeHtml(yearAndSection.year)}</td>
                  <td>${escapeHtml(yearAndSection.section)}</td>
                  <td>${escapeHtml(timeIn)}</td>
                  <td>${escapeHtml(timeOut)}</td>
                </tr>`;
              }).join("")}</tbody>
            </table>
          </div>
        </section>`).join("")
    : `<p class="report-empty">${normalizedSearch
      ? `No present attendance record matched "${escapeHtml(searchTerm.trim())}". Try another name or Student ID.`
      : "No members were recorded as present for this event."}</p>`;
  return `
    <header class="report-preview-header">
      <div>
        <p class="eyebrow dark">Selected event</p>
        <h3>${escapeHtml(event.event_name || "Attendance report")}</h3>
        <p>${escapeHtml(event.event_theme || "Attendance copy")}</p>
      </div>
      <div class="report-preview-count">
        <strong>${attendeeCount}</strong>
        <span>${normalizedSearch
          ? attendeeCount === 1 ? "matching record" : "matching records"
          : attendeeCount === 1 ? "member present" : "members present"}</span>
      </div>
    </header>
    <details class="report-event-details">
      <summary>
        <span>
          <strong class="report-details-title">Event details</strong>
          <small>View the event date, time, venue, and other information</small>
        </span>
        <span class="report-details-toggle"><span>Show details</span><span>Hide details</span></span>
      </summary>
      <dl>${details.map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join("")}</dl>
    </details>
    <section class="report-attendance-section">
      <div class="report-attendance-heading">
        <div>
          <h4>Attendance by scholarship</h4>
          <p>Present members, alphabetized within each scholarship.</p>
        </div>
        <span>${visibleGroups.length} ${visibleGroups.length === 1 ? "group" : "groups"}</span>
      </div>
      ${groupHtml}
    </section>`;
}

function escapeXml(value) {
  return String(value ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/[&<>"']/g, character => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&apos;"
    })[character]);
}

function wordParagraph(text, options = {}) {
  const paragraphProperties = [
    options.keepNext ? "<w:keepNext/>" : "",
    `<w:spacing w:after="${options.spacingAfter ?? 100}"/>`,
    options.align ? `<w:jc w:val="${options.align}"/>` : ""
  ].filter(Boolean).join("");
  const runProperties = [
    options.bold ? "<w:b/>" : "",
    options.color ? `<w:color w:val="${options.color}"/>` : "",
    `<w:sz w:val="${options.size || 18}"/>`
  ].filter(Boolean).join("");
  return `<w:p><w:pPr>${paragraphProperties}</w:pPr><w:r><w:rPr>${runProperties}</w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;
}

function wordTable(rows, columnWidths) {
  const totalWidth = columnWidths.reduce((sum, width) => sum + width, 0);
  const borders = `<w:tblBorders>
    <w:top w:val="single" w:sz="4" w:color="AAB6C5"/>
    <w:left w:val="single" w:sz="4" w:color="AAB6C5"/>
    <w:bottom w:val="single" w:sz="4" w:color="AAB6C5"/>
    <w:right w:val="single" w:sz="4" w:color="AAB6C5"/>
    <w:insideH w:val="single" w:sz="4" w:color="AAB6C5"/>
    <w:insideV w:val="single" w:sz="4" w:color="AAB6C5"/>
  </w:tblBorders>`;
  const tableRows = rows.map((row, rowIndex) => `
    <w:tr><w:trPr><w:cantSplit/>${rowIndex === 0 && row.some(cell => cell.header) ? "<w:tblHeader/>" : ""}</w:trPr>
      ${row.map((cell, cellIndex) => {
        const width = columnWidths[cellIndex];
        const shading = cell.fill ? `<w:shd w:fill="${cell.fill}"/>` : "";
        const color = cell.color ? `<w:color w:val="${cell.color}"/>` : "";
        const formatting = `${cell.bold ? "<w:b/>" : ""}${color}<w:sz w:val="${cell.header ? 16 : 15}"/>`;
        return `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${shading}<w:vAlign w:val="center"/></w:tcPr><w:p><w:pPr><w:spacing w:after="0"/></w:pPr><w:r><w:rPr>${formatting}</w:rPr><w:t xml:space="preserve">${escapeXml(cell.text)}</w:t></w:r></w:p></w:tc>`;
      }).join("")}
    </w:tr>`).join("");
  return `<w:tbl><w:tblPr><w:tblW w:w="${totalWidth}" w:type="dxa"/>${borders}<w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="70" w:type="dxa"/><w:left w:w="90" w:type="dxa"/><w:bottom w:w="70" w:type="dxa"/><w:right w:w="90" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${columnWidths.map(width => `<w:gridCol w:w="${width}"/>`).join("")}</w:tblGrid>${tableRows}</w:tbl>`;
}

function buildAttendanceReportBody(event, groups, organizationName) {
  const title = wordParagraph("EVENT ATTENDANCE REPORT", {
    align: "center",
    bold: true,
    color: "173F73",
    size: 28,
    spacingAfter: 180
  });
  const detailsHeading = wordParagraph("EVENT DETAILS", { bold: true, color: "173F73", size: 20, keepNext: true });
  const detailsRows = getReportEventDetails(event, organizationName).map(([label, value]) => [
    { text: label, bold: true, fill: "E9EEF4", color: "0B1F3A" },
    { text: value }
  ]);
  let body = `${title}${detailsHeading}${wordTable(detailsRows, [1900, 8100])}`;
  body += wordParagraph("ATTENDANCE BY SCHOLARSHIP", { bold: true, color: "173F73", size: 20, spacingAfter: 100 });
  if (!groups.length) return `${body}${wordParagraph("No members were recorded as present for this event.")}`;

  const columnWidths = [2200, 3000, 1100, 900, 1400, 1400];
  for (const group of groups) {
    body += wordParagraph(`Scholarship: ${group.scholarship}`, {
      bold: true,
      color: "0B1F3A",
      size: 18,
      keepNext: true,
      spacingAfter: 60
    });
    const rows = [[
      { text: "Name", header: true, bold: true, fill: "173F73", color: "FFFFFF" },
      { text: "Program", header: true, bold: true, fill: "173F73", color: "FFFFFF" },
      { text: "Year", header: true, bold: true, fill: "173F73", color: "FFFFFF" },
      { text: "Section", header: true, bold: true, fill: "173F73", color: "FFFFFF" },
      { text: "Time in", header: true, bold: true, fill: "173F73", color: "FFFFFF" },
      { text: "Time out", header: true, bold: true, fill: "173F73", color: "FFFFFF" }
    ]];
    for (const attendee of group.attendees) {
      const yearAndSection = getReportYearAndSection(attendee.member);
      rows.push([
        { text: attendee.member.full_name || "—" },
        { text: attendee.member.program || "—" },
        { text: yearAndSection.year },
        { text: yearAndSection.section },
        { text: attendee.timeIn },
        { text: attendee.timeOut }
      ]);
    }
    body += wordTable(rows, columnWidths);
  }
  return body;
}

async function downloadAttendanceReport(event, groups, organizationName) {
  if (!window.JSZip) throw new Error("The DOCX generator did not load. Refresh the page and try again.");
  const templateResponse = await fetch("headingforreport/Letterhead-Blank-A4.docx");
  if (!templateResponse.ok) throw new Error("The report letterhead template could not be loaded.");
  const zip = await window.JSZip.loadAsync(await templateResponse.arrayBuffer());
  const documentFile = zip.file("word/document.xml");
  if (!documentFile) throw new Error("The report template is missing its document body.");
  const documentXml = await documentFile.async("string");
  const bodyStart = documentXml.indexOf("<w:body>");
  const sectionStart = documentXml.indexOf("<w:sectPr", bodyStart);
  if (bodyStart < 0 || sectionStart < 0) throw new Error("The report template has an unsupported document structure.");
  const generatedXml = `${documentXml.slice(0, bodyStart + "<w:body>".length)}${buildAttendanceReportBody(event, groups, organizationName)}${documentXml.slice(sectionStart)}`;
  zip.file("word/document.xml", generatedXml);
  const blob = await zip.generateAsync({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    compression: "DEFLATE"
  });
  const safeName = String(event.event_name || "event").replace(/[<>:"/\\|?*\u0000-\u001F]/g, "-").trim().replace(/\s+/g, "-");
  const link = document.createElement("a");
  const objectUrl = URL.createObjectURL(blob);
  link.href = objectUrl;
  link.download = `attendance-${safeName}-${event.event_date || "report"}.docx`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

async function loadAdminView(view) {
  if (html5QrCode) {
    try {
      await stopScanner();
    } catch (error) {
      console.error("Could not stop the QR scanner before changing admin views:", error);
    }
  }
  qsa("[data-admin-view]").forEach(button => button.classList.toggle("active", button.dataset.adminView === view));
  const content = qs("#adminContent");
  const isSubAdmin = activeOrganization?.role === "sub_admin";
  if (view === "subadmins") {
    if (!activeOrganization || !["organization_admin", "platform_admin"].includes(activeOrganization.role)) {
      content.innerHTML = `<h2>Sub-admins</h2><div class="scan-result error">Only organization administrators can manage sub-admins.</div>`;
      return;
    }
    content.innerHTML = `
      <h2>Sub-admins</h2>
      <p>Create a read-only admin account for this organization. Sub-admins can view organization data and scan attendance, but cannot change members or events.</p>
      <form id="subAdminForm" class="event-form sub-admin-form">
        <div class="field-group">
          <label for="subAdminEmail">BISU email</label>
          <input id="subAdminEmail" type="email" autocomplete="email" maxlength="180" required>
        </div>
        <div class="field-group">
          <label for="subAdminPassword">Password to share privately</label>
          <input id="subAdminPassword" type="password" autocomplete="new-password" minlength="12" maxlength="128" required>
          <small>Use at least 12 characters. This password will not be emailed.</small>
        </div>
        <div class="field-group">
          <label for="subAdminPasswordConfirm">Confirm password</label>
          <input id="subAdminPasswordConfirm" type="password" autocomplete="new-password" minlength="12" maxlength="128" required>
        </div>
        <p id="subAdminMessage" class="form-message event-form-wide" role="status" aria-live="polite"></p>
        <div class="sub-admin-form-actions event-form-wide">
          <button id="createSubAdmin" class="primary-button" type="submit">Create sub-admin</button>
        </div>
      </form>
      <section class="sub-admin-list-section" aria-labelledby="subAdminListTitle">
        <div class="sub-admin-list-heading">
          <div>
            <h3 id="subAdminListTitle">Current sub-admins</h3>
            <p>Revoking access disables their sub-admin role without deleting their sign-in account. You can restore access later.</p>
          </div>
          <button id="refreshSubAdmins" class="secondary-button" type="button">Refresh list</button>
        </div>
        <p id="subAdminListMessage" class="form-message" role="status" aria-live="polite">Loading sub-admin accounts...</p>
        <div id="subAdminListTableWrap" class="admin-table-wrap sub-admin-table-wrap" hidden>
          <table class="admin-table sub-admin-table">
            <thead><tr><th>BISU email</th><th>Added</th><th>Access</th></tr></thead>
            <tbody id="subAdminRows"></tbody>
          </table>
        </div>
      </section>`;
    content.insertAdjacentHTML("beforeend", `
      <section class="sub-admin-list-section" aria-labelledby="revokedSubAdminTitle">
        <div class="sub-admin-list-heading">
          <div>
            <h3 id="revokedSubAdminTitle">Revoked sub-admins</h3>
            <p>Newly revoked accounts appear here. For an account revoked before this update, enter its existing BISU email below.</p>
          </div>
        </div>
        <form id="subAdminRestoreForm" class="sub-admin-restore-form">
          <div class="field-group">
            <label for="restoreSubAdminEmail">Existing BISU account email</label>
            <input id="restoreSubAdminEmail" type="email" autocomplete="email" maxlength="180" required>
          </div>
          <button id="restoreSubAdminByEmail" class="secondary-button" type="submit">Restore access</button>
          <p id="restoreSubAdminMessage" class="form-message" role="status" aria-live="polite"></p>
        </form>
        <p id="revokedSubAdminListMessage" class="form-message" role="status" aria-live="polite">Loading revoked accounts...</p>
        <div id="revokedSubAdminTableWrap" class="admin-table-wrap sub-admin-table-wrap" hidden>
          <table class="admin-table sub-admin-table">
            <thead><tr><th>BISU email</th><th>Originally added</th><th>Access</th></tr></thead>
            <tbody id="revokedSubAdminRows"></tbody>
          </table>
        </div>
      </section>`);
    const manageSubAdmins = async requestBody => {
      const { data, error } = await supabase.functions.invoke("manage-sub-admins", { body: requestBody });
      if (error) {
        let responseMessage = error.message || "Unable to manage sub-admin accounts.";
        if (error.context && typeof error.context.clone === "function") {
          try {
            const responseBody = await error.context.clone().json();
            if (responseBody?.error) responseMessage = responseBody.error;
          } catch (parseError) {
            console.error("Could not read sub-admin management error response:", parseError);
          }
        }
        throw new Error(responseMessage);
      }
      if (data?.error) throw new Error(data.error);
      if (!data) throw new Error("The sub-admin service returned an empty response.");
      return data;
    };
    const subAdminListMessage = qs("#subAdminListMessage");
    const subAdminListTableWrap = qs("#subAdminListTableWrap");
    const revokedSubAdminListMessage = qs("#revokedSubAdminListMessage");
    const revokedSubAdminTableWrap = qs("#revokedSubAdminTableWrap");
    const renderSubAdminRows = (accounts, actionLabel) => accounts.map(subAdmin => {
      const createdAt = Date.parse(subAdmin.created_at);
      const addedDate = Number.isFinite(createdAt) ? new Date(createdAt).toLocaleDateString() : "—";
      const action = actionLabel === "Revoke access"
        ? `<button class="event-action-delete sub-admin-revoke" type="button" data-sub-admin-email="${escapeHtml(subAdmin.email)}" data-sub-admin-id="${escapeHtml(subAdmin.user_id)}">${actionLabel}</button>`
        : `<button class="secondary-button sub-admin-restore" type="button" data-sub-admin-email="${escapeHtml(subAdmin.email)}">${actionLabel}</button>`;
      return `<tr><td>${escapeHtml(subAdmin.email)}</td><td>${escapeHtml(addedDate)}</td><td>${action}</td></tr>`;
    }).join("");
    const refreshSubAdminList = async () => {
      subAdminListMessage.textContent = "Loading sub-admin accounts...";
      subAdminListMessage.className = "form-message";
      subAdminListMessage.hidden = false;
      subAdminListTableWrap.hidden = true;
      revokedSubAdminListMessage.textContent = "Loading revoked accounts...";
      revokedSubAdminListMessage.className = "form-message";
      revokedSubAdminListMessage.hidden = false;
      revokedSubAdminTableWrap.hidden = true;
      try {
        const data = await manageSubAdmins({ action: "list", organization_slug: activeOrganization.slug });
        const isValidAccountList = accounts => Array.isArray(accounts) && accounts.every(subAdmin =>
          subAdmin
          && typeof subAdmin.user_id === "string"
          && typeof subAdmin.email === "string"
          && typeof subAdmin.created_at === "string"
        );
        if (!isValidAccountList(data.subAdmins) || !isValidAccountList(data.revokedSubAdmins)) {
          throw new Error("The sub-admin list response was invalid.");
        }
        if (!data.subAdmins.length) {
          subAdminListMessage.textContent = "There are no active sub-admin accounts for this organization.";
        } else {
          qs("#subAdminRows").innerHTML = renderSubAdminRows(data.subAdmins, "Revoke access");
          subAdminListMessage.hidden = true;
          subAdminListTableWrap.hidden = false;
        }
        if (!data.revokedSubAdmins.length) {
          revokedSubAdminListMessage.textContent = "There are no revoked sub-admin accounts for this organization.";
        } else {
          qs("#revokedSubAdminRows").innerHTML = renderSubAdminRows(data.revokedSubAdmins, "Allow access");
          revokedSubAdminListMessage.hidden = true;
          revokedSubAdminTableWrap.hidden = false;
        }
        return true;
      } catch (error) {
        subAdminListMessage.textContent = error.message || "Unable to load sub-admin accounts.";
        subAdminListMessage.className = "form-message error";
        revokedSubAdminListMessage.hidden = true;
        return false;
      }
    };
    qs("#refreshSubAdmins").addEventListener("click", async event => {
      const button = event.currentTarget;
      button.disabled = true;
      button.textContent = "Refreshing...";
      await refreshSubAdminList();
      button.disabled = false;
      button.textContent = "Refresh list";
    });
    qs("#subAdminRows").addEventListener("click", async event => {
      const button = event.target.closest("[data-sub-admin-id]");
      if (!button) return;
      const userId = button.dataset.subAdminId;
      const email = button.dataset.subAdminEmail;
      if (!window.confirm(`Revoke sub-admin access for ${email}? Their sign-in account will not be deleted.`)) return;
      button.disabled = true;
      button.textContent = "Revoking...";
      try {
        await manageSubAdmins({
          action: "revoke",
          organization_slug: activeOrganization.slug,
          user_id: userId
        });
        const refreshed = await refreshSubAdminList();
        subAdminListMessage.textContent = refreshed
          ? `Sub-admin access revoked for ${email}.`
          : `Access was revoked for ${email}, but the list could not be refreshed.`;
        subAdminListMessage.className = "form-message success";
        subAdminListMessage.hidden = false;
      } catch (error) {
        subAdminListMessage.textContent = error.message || "Unable to revoke sub-admin access.";
        subAdminListMessage.className = "form-message error";
        subAdminListMessage.hidden = false;
        button.disabled = false;
        button.textContent = "Revoke access";
      }
    });
    const restoreSubAdminAccess = async email => {
      const result = await manageSubAdmins({
        action: "restore",
        organization_slug: activeOrganization.slug,
        email
      });
      const refreshed = await refreshSubAdminList();
      return result.alreadyActive
        ? `Sub-admin access is already active for ${email}.`
        : refreshed
          ? `Sub-admin access restored for ${email}.`
          : `Access was restored for ${email}, but the list could not be refreshed.`;
    };
    qs("#revokedSubAdminRows").addEventListener("click", async event => {
      const button = event.target.closest(".sub-admin-restore");
      if (!button) return;
      const email = button.dataset.subAdminEmail;
      button.disabled = true;
      button.textContent = "Restoring...";
      try {
        const message = await restoreSubAdminAccess(email);
        revokedSubAdminListMessage.textContent = message;
        revokedSubAdminListMessage.className = "form-message success";
        revokedSubAdminListMessage.hidden = false;
      } catch (error) {
        revokedSubAdminListMessage.textContent = error.message || "Unable to restore sub-admin access.";
        revokedSubAdminListMessage.className = "form-message error";
        revokedSubAdminListMessage.hidden = false;
        button.disabled = false;
        button.textContent = "Allow access";
      }
    });
    qs("#subAdminRestoreForm").addEventListener("submit", async event => {
      event.preventDefault();
      const email = qs("#restoreSubAdminEmail").value.trim().toLowerCase();
      const button = qs("#restoreSubAdminByEmail");
      const message = qs("#restoreSubAdminMessage");
      button.disabled = true;
      message.textContent = "Restoring sub-admin access...";
      message.className = "form-message";
      try {
        const result = await manageSubAdmins({
          action: "restore",
          organization_slug: activeOrganization.slug,
          email
        });
        qs("#subAdminRestoreForm").reset();
        const refreshed = await refreshSubAdminList();
        message.textContent = result.alreadyActive
          ? `Sub-admin access is already active for ${email}.`
          : refreshed
            ? `Sub-admin access restored for ${email}.`
            : `Access was restored for ${email}, but the list could not be refreshed.`;
        message.className = "form-message success";
      } catch (error) {
        message.textContent = error.message || "Unable to restore sub-admin access.";
        message.className = "form-message error";
      } finally {
        button.disabled = false;
      }
    });
    qs("#subAdminForm").addEventListener("submit", async event => {
      event.preventDefault();
      const email = qs("#subAdminEmail").value.trim().toLowerCase();
      const password = qs("#subAdminPassword").value;
      const confirmPassword = qs("#subAdminPasswordConfirm").value;
      const button = qs("#createSubAdmin");
      const message = qs("#subAdminMessage");
      if (!/^[^\s@]+@bisu\.edu\.ph$/i.test(email)) {
        message.textContent = "Enter a BISU school email address.";
        message.className = "form-message error event-form-wide";
        return;
      }
      if (password !== confirmPassword) {
        message.textContent = "The passwords do not match.";
        message.className = "form-message error event-form-wide";
        return;
      }
      button.disabled = true;
      message.textContent = "Creating sub-admin account...";
      message.className = "form-message event-form-wide";
      try {
        await manageSubAdmins({ action: "create", organization_slug: activeOrganization.slug, email, password });
        qs("#subAdminForm").reset();
        message.textContent = `Sub-admin account created for ${email}. Share the password with them privately.`;
        message.className = "form-message success event-form-wide";
        await refreshSubAdminList();
      } catch (error) {
        message.textContent = error.message || "Unable to create the sub-admin account.";
        message.className = "form-message error event-form-wide";
      } finally {
        button.disabled = false;
      }
    });
    await refreshSubAdminList();
    return;
  }
  if (view === "scanner") {
    content.innerHTML = `<h2>QR Attendance Scanner</h2><p>Checking the attendance schedule...</p>`;
    const showScannerError = (summary, error, fallback) => {
      const details = typeof error === "string"
        ? error
        : error && typeof error.message === "string"
          ? error.message
          : error && typeof error.details === "string"
            ? error.details
            : fallback;
      content.innerHTML = `
        <h2>QR Attendance Scanner</h2>
        <div class="scan-result error">
          <p>${escapeHtml(summary)}</p>
          <p class="scanner-error-details">${escapeHtml(details)}</p>
          <button id="retryScannerSchedule" class="secondary-button scanner-retry" type="button">Try again</button>
        </div>`;
      qs("#retryScannerSchedule").addEventListener("click", () => loadAdminView("scanner"));
    };
    let events;
    try {
      events = await supabaseQuery("events", {
        select:"id,event_name,event_start_at,event_end_at,entrance_opens_at,entrance_closes_at,exit_opens_at,exit_closes_at,status",
        limit:1000
      });
    } catch (error) {
      showScannerError(
        "Unable to load event schedules. Try again, and check the database migration if the error mentions missing columns.",
        error,
        "No additional error details were provided."
      );
      return;
    }
    const scheduledEvents = events.filter(event =>
      event.status !== "cancelled" &&
      event.event_start_at &&
      event.event_end_at &&
      event.entrance_opens_at &&
      event.entrance_closes_at &&
      event.exit_opens_at &&
      event.exit_closes_at
    );
    if (!scheduledEvents.length) {
      content.innerHTML = `<h2>QR Attendance Scanner</h2><div class="scan-result warning">QR scanning is unavailable until an event with a complete attendance schedule has been created. Go to Events to schedule one.</div>`;
      return;
    }
    const openSessions = getOpenAttendanceSessions(scheduledEvents);
    if (!openSessions.length) {
      content.innerHTML = `<h2>QR Attendance Scanner</h2><div class="scan-result warning">Scanning is closed right now. The scanner is available only during a scheduled entrance or exit attendance session.</div>`;
      return;
    }
    if (openSessions.length > 1) {
      content.innerHTML = `<h2>QR Attendance Scanner</h2><div class="scan-result error">More than one attendance session is open. Scanning is disabled; please contact an administrator.</div>`;
      return;
    }
    const session = openSessions[0];
    const sessionName = session.type === "entrance" ? "Entrance" : "Exit";
    content.innerHTML = `<h2>QR Attendance Scanner</h2><p class="scanner-session-info">${escapeHtml(sessionName)} attendance is open for <strong>${escapeHtml(session.event.event_name)}</strong>.</p><div class="scanner"><p class="scanner-camera-note">On phones, open AttendHub over HTTPS, tap Start camera, and allow camera access. The rear camera is preferred.</p><button id="startScannerButton" class="primary-button scanner-start-button" type="button">Start camera</button><div id="reader" class="scanner-region"></div><div id="scanResult" class="scan-result" role="status" aria-live="polite">Tap Start camera to begin scanning.</div></div>`;
    qs("#startScannerButton").addEventListener("click", async event => {
      const button = event.currentTarget;
      const result = qs("#scanResult");
      button.disabled = true;
      button.textContent = "Starting camera...";
      result.className = "scan-result";
      result.textContent = "Requesting camera access...";
      try {
        await startScanner();
        button.hidden = true;
        result.textContent = "Camera ready. Point it at a student's QR pass.";
      } catch (error) {
        result.className = "scan-result error";
        const errorMessage = typeof error === "string"
          ? error
          : error && typeof error.message === "string"
            ? error.message
            : "";
        result.textContent = errorMessage || "Camera could not start. Check camera permission and HTTPS.";
        button.disabled = false;
        button.textContent = "Try camera again";
      }
    });
    return;
  }
  const title = view[0].toUpperCase() + view.slice(1);
  content.innerHTML = `<h2>${title}</h2><p>Loading organization data...</p>`;
  try {
    if (view === "overview") {
      const [members, events, attendance] = await Promise.all([
        supabaseQuery("members", { select: "id,status", limit: 10000 }),
        supabaseQuery("events", { select: "id,event_name,event_date,event_start_at", limit: 10000 }),
        supabaseQuery("attendance", { select: "event_id,member_id,attendance_type,status", limit: 10000 })
      ]);
      const activeMembers = members.filter(member => member.status === "active");
      const sortedEvents = [...events].sort((a, b) => String(b.event_date || "").localeCompare(String(a.event_date || "")));
      content.innerHTML = `
        <header class="dashboard-page-heading">
          <p class="eyebrow dark">Organization overview</p>
          <h2>Dashboard Overview</h2>
          <p>Membership, events, and attendance at a glance.</p>
        </header>
        <div class="stat-grid">
          <div class="stat-card"><strong>${activeMembers.length}</strong><span>Active members</span></div>
          <div class="stat-card"><strong>${events.length}</strong><span>Total events</span></div>
          <div class="stat-card"><strong>${attendance.length}</strong><span>Attendance records</span></div>
        </div>
        <section class="overview-attendance-panel" aria-labelledby="overviewAttendanceTitle">
          <div class="overview-attendance-heading">
            <div>
              <h3 id="overviewAttendanceTitle">Event attendance</h3>
              <p>Compare registered members with entrance attendance.</p>
            </div>
            <div class="field-group">
              <label for="overviewEventSelect">Select event</label>
              <select id="overviewEventSelect" ${sortedEvents.length ? "" : "disabled"}>
                ${sortedEvents.length
                  ? sortedEvents.map(event => `<option value="${escapeHtml(event.id)}">${escapeHtml(event.event_name)}${event.event_date ? ` (${escapeHtml(event.event_date)})` : ""}</option>`).join("")
                  : `<option value="">No events available</option>`}
              </select>
            </div>
          </div>
          <div id="overviewAttendanceChart" aria-live="polite">
            ${sortedEvents.length
              ? renderEventAttendanceChart(sortedEvents[0], activeMembers, attendance)
              : `<p class="overview-attendance-empty">${isSubAdmin ? "No events have been created for this organization yet." : "Create an event to see its attendance summary."}</p>`}
          </div>
        </section>`;
      if (sortedEvents.length) {
        qs("#overviewEventSelect").addEventListener("change", event => {
          const selectedEvent = sortedEvents.find(item => item.id === event.target.value);
          if (selectedEvent) {
            qs("#overviewAttendanceChart").innerHTML = renderEventAttendanceChart(selectedEvent, activeMembers, attendance);
          }
        });
      }
    } else if (view === "members") {
      const members = await supabaseQuery("members", { select:"id,full_name,student_id,school_email,program,year_level,scholarship_type,scholarship_other,status", limit:1000 });
      const scholarshipTypes = activeOrganization.slug === "scholar-circle"
        ? [...qs("#scholarshipType").options].slice(1).map(option => option.value || option.textContent.trim())
        : [];
      const hasUncategorizedMembers = members.some(member => !member.scholarship_type);
      content.innerHTML = `
        <h2>Members</h2>
        <div class="member-controls">
          <div class="field-group">
            <label for="memberSearch">Search by name or Student ID</label>
            <input id="memberSearch" type="search" placeholder="Enter a name or ID" autocomplete="off">
          </div>
          <div class="field-group">
            <label for="memberScholarshipFilter">Scholarship type</label>
            <select id="memberScholarshipFilter">
              <option value="">All categories</option>
              ${scholarshipTypes.map(type => `<option value="${escapeHtml(type)}">${escapeHtml(type)}</option>`).join("")}
              ${hasUncategorizedMembers ? `<option value="__none__">Not applicable / not set</option>` : ""}
            </select>
          </div>
          <div class="field-group">
            <label for="memberStatusFilter">Account status</label>
            <select id="memberStatusFilter">
              <option value="active" selected>Active members</option>
              <option value="inactive">Deactivated accounts</option>
              <option value="">All members</option>
            </select>
          </div>
        </div>
        <p id="memberCount" class="member-count" aria-live="polite"></p>
        <div class="admin-table-wrap member-table-wrap">
          <table class="admin-table member-table">
            <thead><tr><th>Name</th><th>Program</th><th>Scholarship</th><th>Details</th></tr></thead>
            <tbody id="memberRows"></tbody>
          </table>
        </div>
        <dialog id="memberDetailsDialog" class="event-details-dialog" aria-labelledby="memberDetailsTitle">
          <button id="closeMemberDetails" class="event-details-close" type="button" aria-label="Close member details">&times;</button>
          <div id="memberDetailsContent"></div>
        </dialog>`;
      let visibleMembers = [];
      const renderMembers = () => {
        const searchTerm = qs("#memberSearch").value.trim().toLocaleLowerCase();
        const selectedCategory = qs("#memberScholarshipFilter").value;
        const selectedStatus = qs("#memberStatusFilter").value;
        visibleMembers = members
          .filter(member => {
            const searchableText = `${member.full_name || ""} ${member.student_id || ""}`.toLocaleLowerCase();
            const matchesSearch = searchableText.includes(searchTerm);
            const matchesCategory = !selectedCategory
              || (selectedCategory === "__none__" ? !member.scholarship_type : member.scholarship_type === selectedCategory);
            const matchesStatus = !selectedStatus || member.status === selectedStatus;
            return matchesSearch && matchesCategory && matchesStatus;
          })
          .sort((a, b) => memberLastName(a.full_name).localeCompare(memberLastName(b.full_name), undefined, { sensitivity:"base" })
            || String(a.full_name || "").localeCompare(String(b.full_name || ""), undefined, { sensitivity:"base" }));
        qs("#memberCount").textContent = `Showing ${visibleMembers.length} of ${members.length} members`;
        qs("#memberRows").innerHTML = visibleMembers.length
          ? visibleMembers.map((member, index) => `<tr>
              <td>${escapeHtml(member.full_name || "—")}</td>
              <td>${escapeHtml(member.program || "—")}</td>
              <td>${escapeHtml(member.scholarship_type || "Not applicable")}</td>
              <td><button class="event-details-button" type="button" data-member-details="${index}">See details</button></td>
            </tr>`).join("")
          : `<tr><td colspan="4">No members match these filters.</td></tr>`;
      };
      const memberDetailsDialog = qs("#memberDetailsDialog");
      const memberDetailsContent = qs("#memberDetailsContent");
      let selectedMember = null;
      const renderMemberDetails = member => {
        const scholarship = member.scholarship_type || "Not applicable";
        const scholarshipDetail = member.scholarship_other
          ? `${escapeHtml(scholarship)} — ${escapeHtml(member.scholarship_other)}`
          : escapeHtml(scholarship);
        const memberStatus = member.status === "active" ? "Active" : member.status === "inactive" ? "Deactivated" : "Unknown status";
        const memberStatusClass = member.status === "active" ? "member-status-active" : "member-status-inactive";
        memberDetailsContent.innerHTML = `
          <span class="event-status-badge ${memberStatusClass}">${escapeHtml(memberStatus)}</span>
          <h2 id="memberDetailsTitle">${escapeHtml(member.full_name || "Member details")}</h2>
          <dl class="event-details-grid">
            <div><dt>Student ID</dt><dd>${escapeHtml(member.student_id || "—")}</dd></div>
            <div><dt>School email</dt><dd>${escapeHtml(member.school_email || "—")}</dd></div>
            <div><dt>Program</dt><dd>${escapeHtml(member.program || "—")}</dd></div>
            <div><dt>Year &amp; Block</dt><dd>${escapeHtml(member.year_level || "—")}</dd></div>
            <div><dt>Scholarship</dt><dd>${scholarshipDetail}</dd></div>
          </dl>
          <div class="member-detail-actions" ${isSubAdmin ? "hidden" : ""}>
            <button id="editMemberInfo" class="secondary-button" type="button">Edit information</button>
            <button id="memberStatusToggle" class="${member.status === "active" ? "member-action-deactivate" : "member-action-reactivate"}" type="button">
              ${member.status === "active" ? "Deactivate member" : "Restore member"}
            </button>
            ${member.status === "inactive" ? `<button id="deleteInactiveMember" class="event-action-delete" type="button">Permanently delete member</button>` : ""}
          </div>
          ${isSubAdmin ? `<p class="member-readonly-note">Sub-admin access is view-only for member records.</p>` : ""}
          <p id="memberStatusMessage" class="form-message error" role="alert" hidden></p>`;
      };
      const renderMemberEditForm = member => {
        const isScholarOrganization = activeOrganization.slug === "scholar-circle";
        const availablePrograms = isScholarOrganization ? scholarPrograms : [confickersProgram];
        const programOptions = availablePrograms.includes(member.program)
          ? availablePrograms
          : [member.program, ...availablePrograms].filter(Boolean);
        const yearOptions = [...qs("#yearLevel").options].map(option => option.value).filter(Boolean);
        if (member.year_level && !yearOptions.includes(member.year_level)) yearOptions.unshift(member.year_level);
        const scholarshipOptions = [...qs("#scholarshipType").options]
          .slice(1)
          .map(option => option.value || option.textContent.trim());
        if (member.scholarship_type && !scholarshipOptions.includes(member.scholarship_type)) {
          scholarshipOptions.unshift(member.scholarship_type);
        }
        memberDetailsContent.innerHTML = `
          <h2 id="memberDetailsTitle">Edit member information</h2>
          <form id="memberEditForm" class="event-form member-edit-form">
            <div class="field-group event-form-wide">
              <label for="editMemberFullName">Full name</label>
              <input id="editMemberFullName" name="full_name" value="${escapeHtml(member.full_name || "")}" maxlength="120" required>
            </div>
            <div class="field-group">
              <label for="editMemberStudentId">Student ID</label>
              <input id="editMemberStudentId" name="student_id" value="${escapeHtml(member.student_id || "")}" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required>
            </div>
            <div class="field-group">
              <label for="editMemberEmail">BISU school email</label>
              <input id="editMemberEmail" name="school_email" type="email" value="${escapeHtml(member.school_email || "")}" pattern="[^@\\s]+@bisu\\.edu\\.ph" maxlength="180" required>
            </div>
            <div class="field-group">
              <label for="editMemberProgram">Program</label>
              ${isScholarOrganization
                ? `<select id="editMemberProgram" name="program" required>${programOptions.map(program => `<option value="${escapeHtml(program)}" ${program === member.program ? "selected" : ""}>${escapeHtml(program)}</option>`).join("")}</select>`
                : `<input id="editMemberProgram" name="program" value="${escapeHtml(confickersProgram)}" readonly>`}
            </div>
            <div class="field-group">
              <label for="editMemberYearLevel">Year &amp; Block</label>
              <select id="editMemberYearLevel" name="year_level" required>
                ${yearOptions.map(year => `<option value="${escapeHtml(year)}" ${year === member.year_level ? "selected" : ""}>${escapeHtml(year)}</option>`).join("")}
              </select>
            </div>
            ${isScholarOrganization ? `
              <div class="field-group scholarship-field">
                <label for="editMemberScholarshipType">Scholarship type</label>
                <select id="editMemberScholarshipType" name="scholarship_type" required>
                  <option value="">Select scholarship</option>
                  ${scholarshipOptions.map(type => `<option value="${escapeHtml(type)}" ${type === member.scholarship_type ? "selected" : ""}>${escapeHtml(type)}</option>`).join("")}
                </select>
              </div>
              <div id="editScholarshipOtherField" class="field-group scholarship-field" ${member.scholarship_type === "Others" ? "" : "hidden"}>
                <label for="editMemberScholarshipOther">Please specify scholarship</label>
                <input id="editMemberScholarshipOther" name="scholarship_other" value="${escapeHtml(member.scholarship_other || "")}" maxlength="100">
              </div>
            ` : ""}
            <div class="member-edit-actions">
              <button id="cancelMemberEdit" class="secondary-button" type="button">Cancel</button>
              <button id="saveMemberInfo" class="primary-button" type="submit">Save changes</button>
            </div>
            <p id="memberEditMessage" class="form-message error member-edit-message" role="alert" hidden></p>
          </form>`;
        if (isScholarOrganization) {
          const scholarshipSelect = qs("#editMemberScholarshipType");
          const otherField = qs("#editScholarshipOtherField");
          const otherInput = qs("#editMemberScholarshipOther");
          const updateOtherField = () => {
            const isOther = scholarshipSelect.value === "Others";
            otherField.hidden = !isOther;
            otherInput.required = isOther;
            if (!isOther) otherInput.value = "";
          };
          scholarshipSelect.addEventListener("change", updateOtherField);
          updateOtherField();
        }
      };
      qs("#memberRows").addEventListener("click", clickEvent => {
        const button = clickEvent.target.closest("[data-member-details]");
        if (!button) return;
        const member = visibleMembers[Number(button.dataset.memberDetails)];
        if (!member) return;
        selectedMember = member;
        renderMemberDetails(member);
        memberDetailsDialog.showModal();
      });
      qs("#memberDetailsContent").addEventListener("click", async clickEvent => {
        const member = selectedMember;
        if (!member) return;
        if (clickEvent.target.closest("#editMemberInfo")) {
          renderMemberEditForm(member);
          return;
        }
        if (clickEvent.target.closest("#cancelMemberEdit")) {
          renderMemberDetails(member);
          return;
        }
        const deleteButton = clickEvent.target.closest("#deleteInactiveMember");
        if (deleteButton) {
          if (member.status !== "inactive") return;
          if (!window.confirm(`Permanently delete ${member.full_name || "this member"}? This cannot be undone. Their attendance history and pending verification codes will also be deleted.`)) return;
          deleteButton.disabled = true;
          deleteButton.textContent = "Deleting...";
          const statusMessage = qs("#memberStatusMessage");
          const { data, error } = await supabase
            .from("members")
            .delete()
            .eq("id", member.id)
            .eq("organization_id", activeOrganization.id)
            .eq("status", "inactive")
            .select("id")
            .maybeSingle();
          if (error || !data) {
            statusMessage.textContent = error
              ? `Unable to permanently delete this member: ${error.message}`
              : "This member is no longer deactivated or could not be found.";
            statusMessage.hidden = false;
            deleteButton.disabled = false;
            deleteButton.textContent = "Permanently delete member";
            return;
          }
          memberDetailsDialog.close();
          await loadAdminView("members");
          return;
        }
        const button = clickEvent.target.closest("#memberStatusToggle");
        if (!button) return;
        const memberName = qs("#memberDetailsTitle").textContent;
        const isActive = button.classList.contains("member-action-deactivate");
        if (isActive && !window.confirm(`Deactivate ${memberName}? Their QR pass will stop working. Their attendance history will be preserved.`)) return;
        button.disabled = true;
        button.textContent = isActive ? "Deactivating..." : "Restoring...";
        const statusMessage = qs("#memberStatusMessage");
        const nextStatus = isActive ? "inactive" : "active";
        const { error } = await supabase
          .from("members")
          .update({ status: nextStatus })
          .eq("id", member.id)
          .eq("organization_id", activeOrganization.id)
          .select("id")
          .single();
        if (error) {
          statusMessage.textContent = `Unable to update this member: ${error.message}`;
          statusMessage.hidden = false;
          button.disabled = false;
          button.textContent = isActive ? "Deactivate member" : "Restore member";
          return;
        }
        selectedMember.status = nextStatus;
        memberDetailsDialog.close();
        await loadAdminView("members");
      });
      memberDetailsContent.addEventListener("submit", async submitEvent => {
        const form = submitEvent.target;
        if (form.id !== "memberEditForm" || !selectedMember) return;
        submitEvent.preventDefault();
        const message = qs("#memberEditMessage");
        const saveButton = qs("#saveMemberInfo");
        const formData = new FormData(form);
        const fullName = String(formData.get("full_name") || "").trim();
        const studentId = String(formData.get("student_id") || "").trim();
        const schoolEmail = String(formData.get("school_email") || "").trim().toLowerCase();
        const program = String(formData.get("program") || "").trim();
        const yearLevel = String(formData.get("year_level") || "").trim();
        const scholarshipType = activeOrganization.slug === "scholar-circle"
          ? String(formData.get("scholarship_type") || "").trim()
          : null;
        const scholarshipOther = scholarshipType === "Others"
          ? String(formData.get("scholarship_other") || "").trim()
          : null;
        const showEditError = errorMessage => {
          message.textContent = errorMessage;
          message.hidden = false;
        };
        if (!fullName || fullName.length > 120) {
          showEditError("Enter a name between 1 and 120 characters.");
          return;
        }
        if (!/^[0-9]{6}$/.test(studentId)) {
          showEditError("Student ID must contain exactly six digits.");
          return;
        }
        if (!bisuEmailPattern.test(schoolEmail)) {
          showEditError("Use a valid @bisu.edu.ph email address.");
          return;
        }
        if (!program || !yearLevel || (activeOrganization.slug === "scholar-circle" && !scholarshipType)) {
          showEditError("Complete all required member fields.");
          return;
        }
        if (scholarshipType === "Others" && !scholarshipOther) {
          showEditError("Please specify the scholarship.");
          return;
        }
        const updates = {
          full_name: fullName,
          student_id: studentId,
          school_email: schoolEmail,
          program,
          college: activeOrganization.slug === "confickers" ? "Computer Science" : program,
          year_level: yearLevel,
          scholarship_type: scholarshipType,
          scholarship_other: scholarshipOther
        };
        saveButton.disabled = true;
        saveButton.textContent = "Saving...";
        const { error } = await supabase
          .from("members")
          .update(updates)
          .eq("id", selectedMember.id)
          .eq("organization_id", activeOrganization.id)
          .select("id")
          .single();
        if (error) {
          showEditError(error.code === "23505"
            ? "That Student ID or email is already used by another member in this organization."
            : `Unable to save member information: ${error.message}`);
          saveButton.disabled = false;
          saveButton.textContent = "Save changes";
          return;
        }
        Object.assign(selectedMember, updates);
        renderMembers();
        renderMemberDetails(selectedMember);
      });
      qs("#closeMemberDetails").addEventListener("click", () => memberDetailsDialog.close());
      memberDetailsDialog.addEventListener("click", clickEvent => {
        if (clickEvent.target === memberDetailsDialog) memberDetailsDialog.close();
      });
      qs("#memberSearch").addEventListener("input", renderMembers);
      qs("#memberScholarshipFilter").addEventListener("change", renderMembers);
      qs("#memberStatusFilter").addEventListener("change", renderMembers);
      renderMembers();
    } else if (view === "events") {
      content.innerHTML = `
        <div class="events-heading">
          <div>
            <h2>Events</h2>
            <p class="event-time-note">All times use Philippines time (Asia/Manila). Entrance scanning opens earlier on the event day and closes when the event starts; exit scanning opens one hour before the event ends.</p>
          </div>
          <button id="openEventForm" class="primary-button" type="button" ${isSubAdmin ? "hidden" : ""}>Create event</button>
        </div>
        <div id="eventPageMessage" class="form-message event-page-message" role="status" hidden></div>
        <section id="eventFormPanel" class="event-form-panel" aria-label="Create event" hidden>
          <div class="event-form-panel-heading">
            <div><h3 id="eventFormTitle">Create an event</h3><p>Set the event schedule and its entrance and exit attendance times.</p></div>
            <button id="cancelEventForm" class="secondary-button" type="button">Cancel</button>
          </div>
          <form id="eventForm" class="event-form">
            <div class="field-group"><label for="eventName">Event Name</label><input id="eventName" maxlength="120" required></div>
            <div class="field-group"><label for="eventTheme">Event Theme</label><input id="eventTheme" maxlength="160" required></div>
            <div class="field-group event-form-wide"><label for="eventDescription">Description</label><textarea id="eventDescription" maxlength="2000" required></textarea></div>
            <div class="field-group"><label for="eventDate">Event Date</label><input id="eventDate" type="date" required><small>All event and scanning times use this date.</small></div>
            <div class="field-group"><label for="eventStartAt">Official Start Time</label><input id="eventStartAt" type="time" step="60" required></div>
            <div class="field-group"><label for="eventEndAt">Official End Time</label><input id="eventEndAt" type="time" step="60" required></div>
            <div class="field-group"><label for="eventVenue">Venue</label><input id="eventVenue" maxlength="200" required></div>
            <div class="field-group"><label for="guestSpeaker">Guest Speaker (optional)</label><input id="guestSpeaker" maxlength="160"></div>
            <div class="field-group"><label for="entranceOpensAt">Entrance Scanning Starts</label><input id="entranceOpensAt" type="time" step="60" required></div>
            <div class="field-group"><label for="entranceClosesAt">Entrance Scanning Ends</label><input id="entranceClosesAt" type="time" step="60" required></div>
            <div class="field-group"><label for="exitOpensAt">Exit Scanning Starts</label><input id="exitOpensAt" type="time" step="60" required></div>
            <div class="field-group"><label for="exitClosesAt">Exit Scanning Ends</label><input id="exitClosesAt" type="time" step="60" required></div>
            <div id="eventFormMessage" class="form-message event-form-wide" role="alert"></div>
            <button id="saveEventButton" class="primary-button event-form-wide" type="submit">Create Event</button>
          </form>
        </section>
        <div class="event-list-heading"><h3>Scheduled Events</h3><span id="eventCount"></span></div>
        <div id="eventCards" class="event-card-grid"></div>
        <dialog id="eventDetailsDialog" class="event-details-dialog" aria-labelledby="eventDetailsTitle">
          <button id="closeEventDetails" class="event-details-close" type="button" aria-label="Close event details">&times;</button>
          <div id="eventDetailsContent"></div>
        </dialog>`;
      let existingEvents = [];
      const getEventDisplayData = event => {
        const officialSchedule = event.event_start_at && event.event_end_at
          ? `${formatManilaDateTime(event.event_start_at)} to ${formatManilaDateTime(event.event_end_at)}`
          : event.event_date || "Schedule needed";
        const entranceSession = event.entrance_opens_at && event.entrance_closes_at
          ? `${formatManilaDateTime(event.entrance_opens_at)} to ${formatManilaDateTime(event.entrance_closes_at)}`
          : "Schedule needed";
        const exitSession = event.exit_opens_at && event.exit_closes_at
          ? `${formatManilaDateTime(event.exit_opens_at)} to ${formatManilaDateTime(event.exit_closes_at)}`
          : "Schedule needed";
        return { officialSchedule, entranceSession, exitSession };
      };
      const renderEvents = async () => {
        existingEvents = await supabaseQuery("events", {
          select:"id,event_name,event_theme,description,venue,guest_speaker,event_date,event_start_at,event_end_at,entrance_opens_at,entrance_closes_at,exit_opens_at,exit_closes_at,status",
          limit:1000
        });
        const statusOrder = { Active:0, Upcoming:1, Completed:2, "Schedule needed":3, Cancelled:4 };
        existingEvents.sort((a, b) => {
          const statusDifference = statusOrder[getEventStatus(a)] - statusOrder[getEventStatus(b)];
          if (statusDifference) return statusDifference;
          return Date.parse(a.event_start_at || a.event_date) - Date.parse(b.event_start_at || b.event_date);
        });
        qs("#eventCount").textContent = `${existingEvents.length} event${existingEvents.length === 1 ? "" : "s"}`;
        qs("#eventCards").innerHTML = existingEvents.length
          ? existingEvents.map((event, index) => {
            const status = getEventStatus(event);
            const statusClass = status.toLowerCase().replace(/[^a-z]+/g, "-");
            const display = getEventDisplayData(event);
            return `<article class="event-card">
              <div class="event-card-top"><span class="event-status-badge event-status-${statusClass}">${escapeHtml(status)}</span></div>
              <h4>${escapeHtml(event.event_name)}</h4>
              <p class="event-card-theme">${escapeHtml(event.event_theme || "No theme specified")}</p>
              <div class="event-card-info">
                <p><span>Date &amp; Time</span><strong>${escapeHtml(display.officialSchedule)}</strong></p>
                <p><span>Venue</span><strong>${escapeHtml(event.venue || "—")}</strong></p>
              </div>
              <button class="event-details-button" type="button" data-event-details="${index}">See details</button>
            </article>`;
          }).join("")
          : `<div class="events-empty-state"><h4>No events yet</h4><p>${isSubAdmin ? "No events have been created for this organization yet." : "Create an event to see its schedule and attendance sessions here."}</p></div>`;
      };
      const eventFormPanel = qs("#eventFormPanel");
      const openEventFormButton = qs("#openEventForm");
      const eventForm = qs("#eventForm");
      const eventDateInput = qs("#eventDate");
      const eventStartInput = qs("#eventStartAt");
      const eventEndInput = qs("#eventEndAt");
      const entranceOpenInput = qs("#entranceOpensAt");
      const entranceCloseInput = qs("#entranceClosesAt");
      const exitOpenInput = qs("#exitOpensAt");
      const exitCloseInput = qs("#exitClosesAt");
      let editingEventId = null;
      const resetEventForm = () => {
        eventForm.reset();
        editingEventId = null;
        qs("#eventFormTitle").textContent = "Create an event";
        qs("#saveEventButton").textContent = "Create Event";
        qs("#eventFormMessage").textContent = "";
      };
      const openEventForm = eventRecord => {
        if (eventRecord && ["Active", "Completed"].includes(getEventStatus(eventRecord))) {
          const pageMessage = qs("#eventPageMessage");
          pageMessage.textContent = "Active or completed events cannot be edited.";
          pageMessage.className = "form-message error event-page-message";
          pageMessage.hidden = false;
          return;
        }
        resetEventForm();
        if (eventRecord) {
          editingEventId = eventRecord.id;
          qs("#eventFormTitle").textContent = "Edit event";
          qs("#saveEventButton").textContent = "Save changes";
          qs("#eventName").value = eventRecord.event_name || "";
          qs("#eventTheme").value = eventRecord.event_theme || "";
          qs("#eventDescription").value = eventRecord.description || "";
          qs("#eventVenue").value = eventRecord.venue || "";
          qs("#guestSpeaker").value = eventRecord.guest_speaker || "";
          eventDateInput.value = eventRecord.event_date || isoToManilaDateTimeInput(eventRecord.event_start_at).split("T")[0];
          eventStartInput.value = isoToManilaTimeInput(eventRecord.event_start_at);
          eventEndInput.value = isoToManilaTimeInput(eventRecord.event_end_at);
          entranceOpenInput.value = isoToManilaTimeInput(eventRecord.entrance_opens_at);
          entranceCloseInput.value = isoToManilaTimeInput(eventRecord.entrance_closes_at);
          exitOpenInput.value = isoToManilaTimeInput(eventRecord.exit_opens_at);
          exitCloseInput.value = isoToManilaTimeInput(eventRecord.exit_closes_at);
        }
        qs("#eventPageMessage").hidden = true;
        eventFormPanel.hidden = false;
        qs("#eventName").focus();
      };
      openEventFormButton.addEventListener("click", () => openEventForm());
      qs("#cancelEventForm").addEventListener("click", () => {
        resetEventForm();
        eventFormPanel.hidden = true;
        openEventFormButton.focus();
      });
      const eventDetailsDialog = qs("#eventDetailsDialog");
      qs("#eventCards").addEventListener("click", clickEvent => {
        const button = clickEvent.target.closest("[data-event-details]");
        if (!button) return;
        const selectedEvent = existingEvents[Number(button.dataset.eventDetails)];
        if (!selectedEvent) return;
        const display = getEventDisplayData(selectedEvent);
        const status = getEventStatus(selectedEvent);
        const canEditEvent = status !== "Active" && status !== "Completed";
        const statusClass = status.toLowerCase().replace(/[^a-z]+/g, "-");
        qs("#eventDetailsContent").innerHTML = `
          <span class="event-status-badge event-status-${statusClass}">${escapeHtml(status)}</span>
          <h2 id="eventDetailsTitle">${escapeHtml(selectedEvent.event_name)}</h2>
          <p class="event-details-theme">${escapeHtml(selectedEvent.event_theme || "No theme specified")}</p>
          <p class="event-details-description">${escapeHtml(selectedEvent.description || "No description provided.")}</p>
          <dl class="event-details-grid">
            <div><dt>Official schedule</dt><dd>${escapeHtml(display.officialSchedule)}</dd></div>
            <div><dt>Venue</dt><dd>${escapeHtml(selectedEvent.venue || "—")}</dd></div>
            <div><dt>Guest speaker</dt><dd>${escapeHtml(selectedEvent.guest_speaker || "Not specified")}</dd></div>
            <div><dt>Entrance attendance</dt><dd>${escapeHtml(display.entranceSession)}</dd></div>
            <div><dt>Exit attendance</dt><dd>${escapeHtml(display.exitSession)}</dd></div>
          </dl>
          ${isSubAdmin
            ? `<p class="member-readonly-note">Sub-admin access is view-only for event records.</p>`
            : `<div id="eventDetailsActionMessage" class="form-message" role="alert"></div>
              <p class="event-delete-warning">Deleting an event also permanently removes its attendance records.</p>
              <div class="event-detail-actions">
                ${canEditEvent ? `<button id="editEventButton" class="secondary-button" type="button">Edit event</button>` : `<p class="member-readonly-note">Active or completed events cannot be edited.</p>`}
                <button id="deleteEventButton" class="event-action-delete" type="button">Delete event</button>
              </div>`}`;
        eventDetailsDialog.showModal();
        const editEventButton = qs("#editEventButton");
        if (editEventButton) {
          editEventButton.addEventListener("click", () => {
            eventDetailsDialog.close();
            openEventForm(selectedEvent);
          });
        }
        const deleteEventButton = qs("#deleteEventButton");
        if (deleteEventButton) deleteEventButton.addEventListener("click", async deleteEvent => {
          const button = deleteEvent.currentTarget;
          if (!window.confirm(`Delete "${selectedEvent.event_name}"? This permanently deletes the event and all of its attendance records.`)) return;
          button.disabled = true;
          const actionMessage = qs("#eventDetailsActionMessage");
          actionMessage.textContent = "";
          try {
            const { data, error } = await supabase.from("events")
              .delete()
              .eq("id", selectedEvent.id)
              .eq("organization_id", activeOrganization.id)
              .select("id");
            if (error) throw error;
            if (!data?.length) throw new Error("Event not found or you do not have permission to delete it.");
          } catch (error) {
            actionMessage.textContent = error.message || "Unable to delete the event.";
            actionMessage.className = "form-message error";
            button.disabled = false;
            return;
          }
          eventDetailsDialog.close();
          const pageMessage = qs("#eventPageMessage");
          pageMessage.textContent = "Event and its attendance records deleted.";
          pageMessage.className = "form-message success event-page-message";
          pageMessage.hidden = false;
          try {
            await renderEvents();
          } catch (error) {
            pageMessage.textContent = `Event deleted, but the list could not refresh: ${error.message || "Unable to load events."}`;
            pageMessage.className = "form-message warning event-page-message";
          }
        });
      });
      qs("#closeEventDetails").addEventListener("click", () => eventDetailsDialog.close());
      eventDetailsDialog.addEventListener("click", clickEvent => {
        if (clickEvent.target === eventDetailsDialog) eventDetailsDialog.close();
      });
      eventForm.addEventListener("submit", async event => {
        event.preventDefault();
        const button = qs("#saveEventButton");
        const message = qs("#eventFormMessage");
        button.disabled = true;
        message.textContent = "";
        const wasEditing = Boolean(editingEventId);
        let eventSaved = false;
        try {
          if (editingEventId) {
            const eventBeingEdited = existingEvents.find(existingEvent => existingEvent.id === editingEventId);
            if (!eventBeingEdited || ["Active", "Completed"].includes(getEventStatus(eventBeingEdited))) {
              throw new Error("Active or completed events cannot be edited.");
            }
          }
          const eventDate = eventDateInput.value;
          const eventStartAt = manilaDateTimeToIso(`${eventDate}T${eventStartInput.value}`);
          const eventEndAt = manilaDateTimeToIso(`${eventDate}T${eventEndInput.value}`);
          const entranceOpensAt = manilaDateTimeToIso(`${eventDate}T${entranceOpenInput.value}`);
          const entranceClosesAt = manilaDateTimeToIso(`${eventDate}T${entranceCloseInput.value}`);
          const exitOpensAt = manilaDateTimeToIso(`${eventDate}T${exitOpenInput.value}`);
          const exitClosesAt = manilaDateTimeToIso(`${eventDate}T${exitCloseInput.value}`);
          const startTime = Date.parse(eventStartAt);
          const endTime = Date.parse(eventEndAt);
          const entranceOpenTime = Date.parse(entranceOpensAt);
          const entranceCloseTime = Date.parse(entranceClosesAt);
          const exitOpenTime = Date.parse(exitOpensAt);
          const exitCloseTime = Date.parse(exitClosesAt);
          if (endTime <= startTime) throw new Error("The official end must be after the official start.");
          if (entranceCloseTime <= entranceOpenTime) throw new Error("Entrance scanning must end after it starts.");
          if (exitCloseTime <= exitOpenTime) throw new Error("Exit scanning must end after it starts.");
          if (entranceOpenTime < exitCloseTime && exitOpenTime < entranceCloseTime) {
            throw new Error("Entrance and exit scanning windows cannot overlap.");
          }
          const plannedSessions = [
            { start:entranceOpenTime, end:entranceCloseTime },
            { start:exitOpenTime, end:exitCloseTime }
          ];
          const overlapsExistingSession = existingEvents.some(existingEvent => {
            if (existingEvent.id === editingEventId || existingEvent.status === "cancelled" || !existingEvent.entrance_opens_at || !existingEvent.entrance_closes_at || !existingEvent.exit_opens_at || !existingEvent.exit_closes_at) return false;
            const existingSessions = [
              { start:Date.parse(existingEvent.entrance_opens_at), end:Date.parse(existingEvent.entrance_closes_at) },
              { start:Date.parse(existingEvent.exit_opens_at), end:Date.parse(existingEvent.exit_closes_at) }
            ];
            return plannedSessions.some(session => existingSessions.some(existingSession =>
              session.start < existingSession.end && existingSession.start < session.end
            ));
          });
          if (overlapsExistingSession) throw new Error("Attendance sessions cannot overlap another event in this organization.");
          const eventName = qs("#eventName").value.trim();
          const eventTheme = qs("#eventTheme").value.trim();
          const description = qs("#eventDescription").value.trim();
          const venue = qs("#eventVenue").value.trim();
          if (!eventName || !eventTheme || !description || !venue) {
            throw new Error("Complete the event name, theme, description, and venue.");
          }
          const eventData = {
            event_name:eventName,
            event_theme:eventTheme,
            description,
            venue,
            guest_speaker:qs("#guestSpeaker").value.trim() || null,
            event_date:eventDate,
            event_start_at:eventStartAt,
            event_end_at:eventEndAt,
            entrance_opens_at:entranceOpensAt,
            entrance_closes_at:entranceClosesAt,
            exit_opens_at:exitOpensAt,
            exit_closes_at:exitClosesAt
          };
          if (editingEventId) {
            const { data, error } = await supabase.from("events")
              .update(eventData)
              .eq("id", editingEventId)
              .eq("organization_id", activeOrganization.id)
              .select("id")
              .maybeSingle();
            if (error) throw error;
            if (!data) throw new Error("Event not found or you do not have permission to edit it.");
          } else {
            const { error } = await supabase.from("events").insert({
              organization_id:activeOrganization.id,
              ...eventData,
              status:"upcoming"
            });
            if (error) throw error;
          }
          eventSaved = true;
          resetEventForm();
          eventFormPanel.hidden = true;
          openEventFormButton.focus();
          const pageMessage = qs("#eventPageMessage");
          pageMessage.textContent = `${wasEditing ? "Event updated" : "Event created"}. Entrance and exit scanning use separate scheduled sessions.`;
          pageMessage.className = "form-message success event-page-message";
          pageMessage.hidden = false;
        } catch (error) {
          message.textContent = error.message || "Unable to create the event.";
          message.className = "form-message error event-form-wide";
        } finally {
          button.disabled = false;
        }
        if (eventSaved) {
          try {
            await renderEvents();
          } catch (error) {
            const pageMessage = qs("#eventPageMessage");
            pageMessage.textContent = `Event created, but the list could not refresh: ${error.message || "Unable to load events."}`;
            pageMessage.className = "form-message warning event-page-message";
            pageMessage.hidden = false;
          }
        }
      });
      await renderEvents();
    } else if (view === "reports") {
      const [events, members, attendance] = await Promise.all([
        supabaseQuery("events", {
          select: "id,event_name,event_theme,event_date,event_start_at,event_end_at,venue,guest_speaker,status",
          limit: 10000
        }),
        supabaseQuery("members", {
          select: "id,full_name,student_id,program,year_level,section,scholarship_type,scholarship_other",
          limit: 10000
        }),
        supabaseQuery("attendance", {
          select: "event_id,member_id,attendance_timestamp,attendance_type,status",
          limit: 10000
        })
      ]);
      const completedEvents = events
        .filter(event => {
          if (event.status === "cancelled") return false;
          const endTime = Date.parse(event.event_end_at);
          return Number.isFinite(endTime) ? endTime <= Date.now() : event.status === "completed";
        })
        .sort((first, second) =>
          Date.parse(second.event_end_at || second.event_date) - Date.parse(first.event_end_at || first.event_date)
        );
      content.innerHTML = `
        <header class="report-page-heading">
          <p class="eyebrow dark">Attendance records</p>
          <h2>Reports</h2>
          <p>Create a formatted attendance copy for a completed event using the BISU letterhead.</p>
        </header>
        ${completedEvents.length ? `
          <section class="report-builder" aria-labelledby="reportBuilderTitle">
            <div class="report-builder-heading">
              <div>
                <h3 id="reportBuilderTitle">Create attendance copy</h3>
                <p>Choose an event to preview its attendance and download the Word document.</p>
              </div>
              <span class="report-event-count">${completedEvents.length} ${completedEvents.length === 1 ? "completed event" : "completed events"}</span>
            </div>
            <div class="report-toolbar">
              <div class="field-group">
                <label for="reportEventSelect">Completed event</label>
                <select id="reportEventSelect">
                  ${completedEvents.map(event => `<option value="${escapeHtml(event.id)}">${escapeHtml(event.event_name)}${event.event_date ? ` (${escapeHtml(event.event_date)})` : ""}</option>`).join("")}
                </select>
              </div>
              <button id="downloadAttendanceReport" class="primary-button" type="button">Download Word report</button>
            </div>
            <div class="report-search">
              <div class="field-group">
                <label for="reportStudentSearch">Find a student's event record</label>
                <input id="reportStudentSearch" type="search" autocomplete="off" placeholder="Search by name or Student ID">
              </div>
              <small>Search the selected event's present attendance records.</small>
            </div>
          </section>
          <p id="reportMessage" class="form-message report-message" role="status" aria-live="polite" hidden></p>
          <section class="report-preview" aria-label="Attendance report preview">
            <div id="reportPreview"></div>
          </section>
        ` : `
          <div class="report-empty-state">
            <span class="report-empty-icon" aria-hidden="true">↗</span>
            <h3>No completed events yet</h3>
            <p>When an event has ended, it will appear here so you can prepare its attendance copy.</p>
          </div>
        `}`;
      if (completedEvents.length) {
        const selectedEvent = () => completedEvents.find(event => event.id === qs("#reportEventSelect").value);
        const renderSelectedReport = () => {
          const event = selectedEvent();
          if (!event) return;
          const groups = getEventReportGroups(event.id, members, attendance, activeOrganization.slug);
          qs("#reportPreview").innerHTML = renderReportPreview(
            event,
            groups,
            activeOrganization.name,
            qs("#reportStudentSearch").value
          );
        };
        qs("#reportEventSelect").addEventListener("change", () => {
          qs("#reportStudentSearch").value = "";
          renderSelectedReport();
        });
        qs("#reportStudentSearch").addEventListener("input", renderSelectedReport);
        qs("#downloadAttendanceReport").addEventListener("click", async event => {
          const button = event.currentTarget;
          const reportEvent = selectedEvent();
          if (!reportEvent) return;
          button.disabled = true;
          button.textContent = "Preparing report...";
          const message = qs("#reportMessage");
          message.textContent = "";
          message.className = "form-message";
          message.hidden = false;
          try {
            const groups = getEventReportGroups(reportEvent.id, members, attendance, activeOrganization.slug);
            await downloadAttendanceReport(reportEvent, groups, activeOrganization.name);
            message.textContent = "Word attendance report downloaded.";
            message.className = "form-message success";
          } catch (error) {
            message.textContent = error.message || "Unable to generate the attendance report.";
            message.className = "form-message error";
          } finally {
            button.disabled = false;
            button.textContent = "Download Word report";
          }
        });
        renderSelectedReport();
      }
    }
  } catch (error) {
    content.innerHTML = `<h2>${title}</h2><div class="scan-result error">${error.message || "Unable to load organization data."}</div>`;
  }
}

let html5QrCode = null;
async function stopScanner() {
  const scanner = html5QrCode;
  html5QrCode = null;
  if (!scanner) return;
  if (scanner.isScanning) await scanner.stop();
  await scanner.clear();
}

async function startScanner() {
  if (!window.Html5Qrcode) throw new Error("The QR scanner library did not load. Check your internet connection and reload.");
  if (!window.isSecureContext || !navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
    throw new Error("Camera access requires HTTPS on phones. Open AttendHub using its secure HTTPS address and allow camera access.");
  }
  if (html5QrCode) await stopScanner();
  html5QrCode = new Html5Qrcode("reader");
  let scanInProgress = false;
  const scanner = html5QrCode;
  const scannerConfig = {
    fps: 10,
    qrbox: (viewfinderWidth, viewfinderHeight) => {
      const size = Math.floor(Math.min(viewfinderWidth, viewfinderHeight) * 0.75);
      return { width: size, height: size };
    }
  };
  const facingMode = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
    ? "environment"
    : "user";
  await scanner.start({ facingMode }, scannerConfig, async token => {
    if (scanInProgress) return;
    scanInProgress = true;
    const result = qs("#scanResult");
    try {
      scanner.pause(true);
      if (!supabase) throw new Error("Supabase is not configured.");
      const { data, error } = await supabase.functions.invoke("record-attendance", {
        body: { qr_token: token, organization_slug: activeOrganization?.slug }
      });
      if (error) {
        let responseMessage = error.message || "Unable to record attendance.";
        if (error.context && typeof error.context.clone === "function") {
          try {
            const responseBody = await error.context.clone().json();
            if (responseBody?.error) responseMessage = responseBody.error;
          } catch (parseError) {
            console.error("Could not read the attendance scan error response:", parseError);
          }
        }
        throw new Error(responseMessage);
      }
      if (!data || !["success", "duplicate"].includes(data.status)) {
        throw new Error("The attendance service returned an invalid scan response.");
      }
      if (!result) return;
      result.className = data.status === "duplicate" ? "scan-result warning" : "scan-result success";
      if (typeof data.member_name === "string" && data.member_name.trim()) {
        const attendanceType = data.attendance_type === "exit" ? "Exit" : "Entrance";
        result.textContent = data.status === "duplicate"
          ? `${data.member_name} — ${attendanceType.toLowerCase()} attendance was already recorded.`
          : `${data.member_name} — ${attendanceType.toLowerCase()} attendance recorded successfully.`;
      } else if (typeof data.message === "string" && data.message.trim()) {
        result.textContent = data.message;
      } else {
        throw new Error("The scan succeeded, but the service did not return the student's name.");
      }
    } catch (error) {
      if (result) {
        result.className = "scan-result error";
        result.textContent = error.message || "Unable to record attendance.";
      }
    } finally {
      window.setTimeout(() => {
        if (html5QrCode !== scanner) {
          scanInProgress = false;
          return;
        }
        try {
          scanner.resume();
        } catch (error) {
          if (result) {
            result.className = "scan-result error";
            result.textContent = `The scan is complete, but the camera could not resume: ${error.message || "restart the scanner."}`;
          }
        }
        scanInProgress = false;
      }, 1800);
    }
  });
}

supabase?.auth.getSession().then(async ({ data }) => {
  if (!data.session) return;
  adminLoginHasSession = true;
  await loadAdminOrganizations();
  const savedSlug = localStorage.getItem("attendhub_admin_org_slug");
  if (savedSlug) {
    try {
      const organization = await authorizeAdminOrganization(data.session.user.id, savedSlug);
      if (organization) {
        await enterAdmin(organization);
        return;
      }
    } catch (error) {
      console.error("Could not verify the saved admin organization:", error);
    }
    localStorage.removeItem("attendhub_admin_org_slug");
  }
  await prepareAdminLogin();
});

setOrganization("confickers");
window.addEventListener("load", () => {
  renderTurnstile();
  const status = configurationStatus();
  if (status) registrationMessage(status, "error");
});
})();