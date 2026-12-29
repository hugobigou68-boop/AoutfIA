"use strict";

const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { after, before, test } = require("node:test");

const ROOT = path.resolve(__dirname, "..");
const HOST = "127.0.0.1";
const MOCK_PUBLIC_KEY = "mock-public-key";
const MOCK_SERVER_SECRET = "mock-server-secret";
const ADMIN_EMAIL = "admin@example.test";
const PROFILES_PATH = "/rest/v1/aoutfia_access_profiles";

let mockServer;
let backendProcess;
let mockBaseUrl;
let backendBaseUrl;
let nextTestIp = 1;
const users = new Map();
const profiles = new Map();
const tokens = new Map();

function json(res, status, payload) {
  const body = payload === undefined ? "" : JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : {};
}

function createUserId(index) {
  return `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
}

async function handleMockSupabase(req, res) {
  const url = new URL(req.url, mockBaseUrl || "http://127.0.0.1");

  if (url.pathname === "/__test/confirm" && req.method === "POST") {
    const { userId } = await readBody(req);
    const user = [...users.values()].find((candidate) => candidate.id === userId);
    if (!user) return json(res, 404, { error: "unknown user" });
    user.email_confirmed_at = new Date().toISOString();
    const profile = profiles.get(user.id);
    if (profile) profile.email_verified_at = user.email_confirmed_at;
    return json(res, 200, { ok: true });
  }

  if (url.pathname === "/auth/v1/signup" && req.method === "POST") {
    const { email, password } = await readBody(req);
    const normalizedEmail = String(email || "").toLowerCase();
    if (!normalizedEmail || !password || [...users.values()].some((user) => user.email === normalizedEmail)) {
      return json(res, 400, { msg: "invalid signup" });
    }
    const user = {
      id: createUserId(users.size + 1),
      email: normalizedEmail,
      password,
      email_confirmed_at: null,
      created_at: new Date().toISOString(),
    };
    users.set(user.id, user);
    // Simulates the auth.users trigger installed by the supplied migration.
    profiles.set(user.id, {
      user_id: user.id,
      email: user.email,
      status: "pending",
      email_verified_at: null,
      created_at: user.created_at,
      updated_at: user.created_at,
    });
    return json(res, 200, { user: { id: user.id, email: user.email, email_confirmed_at: null }, session: null });
  }

  if (url.pathname === "/auth/v1/token" && req.method === "POST") {
    const { email, password } = await readBody(req);
    const user = [...users.values()].find((candidate) => candidate.email === String(email || "").toLowerCase());
    if (!user || user.password !== password) return json(res, 400, { msg: "invalid credentials" });
    if (!user.email_confirmed_at) return json(res, 400, { msg: "email not confirmed" });
    const accessToken = `mock-session-${user.id}`;
    tokens.set(accessToken, user.id);
    return json(res, 200, {
      access_token: accessToken,
      token_type: "bearer",
      user: { id: user.id, email: user.email, email_confirmed_at: user.email_confirmed_at },
    });
  }

  if (url.pathname === "/auth/v1/user" && req.method === "GET") {
    const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    const userId = tokens.get(token);
    const user = userId && users.get(userId);
    if (!user) return json(res, 401, { msg: "invalid token" });
    return json(res, 200, {
      id: user.id,
      email: user.email,
      email_confirmed_at: user.email_confirmed_at,
      created_at: user.created_at,
    });
  }

  if (url.pathname.startsWith(PROFILES_PATH)) {
    // Simulates RLS: only the server-side credential may access this table.
    if (req.headers.apikey !== MOCK_SERVER_SECRET) {
      return json(res, 403, { code: "42501", message: "row-level security denied" });
    }
    const query = url.searchParams;
    const filter = query.get("user_id") || "";
    const selectedUserId = filter.startsWith("eq.") ? filter.slice(3) : null;

    if (req.method === "GET") {
      const rows = [...profiles.values()].filter((profile) => !selectedUserId || profile.user_id === selectedUserId);
      return json(res, 200, rows);
    }

    if (req.method === "POST") {
      const body = await readBody(req);
      if (!profiles.has(body.user_id)) profiles.set(body.user_id, body);
      if ((req.headers.prefer || "").includes("return=minimal")) return json(res, 201);
      return json(res, 201, [profiles.get(body.user_id)]);
    }

    if (req.method === "PATCH") {
      const body = await readBody(req);
      const row = selectedUserId && profiles.get(selectedUserId);
      if (!row) return json(res, 200, []);
      Object.assign(row, body);
      return json(res, 200, [row]);
    }
  }

  return json(res, 404, { error: "mock route not found" });
}

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, HOST, () => {
      server.removeListener("error", reject);
      resolve(server.address().port);
    });
  });
}

async function waitForBackend() {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    if (backendProcess.exitCode !== null) throw new Error(`Backend exited (${backendProcess.exitCode}).`);
    try {
      const response = await fetch(`${backendBaseUrl}/api/auth/config`);
      if (response.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Backend did not start within 10 seconds.");
}

async function backendRequest(route, options = {}) {
  const headers = new Headers(options.headers || {});
  const ipNumber = nextTestIp++;
  headers.set("X-Forwarded-For", `198.51.100.${((ipNumber - 1) % 200) + 1}`);
  if (options.token) headers.set("Authorization", `Bearer ${options.token}`);
  if (options.body !== undefined && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(`${backendBaseUrl}${route}`, {
    ...options,
    headers,
    body: options.body === undefined ? undefined : typeof options.body === "string" ? options.body : JSON.stringify(options.body),
  });
  const body = await response.json().catch(() => null);
  return { response, body };
}

async function mockRequest(route, options = {}) {
  const response = await fetch(`${mockBaseUrl}${route}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  return { response, body: await response.json().catch(() => null) };
}

async function signup(email, password) {
  const result = await mockRequest("/auth/v1/signup", { method: "POST", body: { email, password } });
  assert.equal(result.response.status, 200);
  assert.equal(result.body.session, null, "email-confirmation flow should not issue a session before confirmation");
  return result.body.user;
}

async function confirmEmail(userId) {
  const result = await mockRequest("/__test/confirm", { method: "POST", body: { userId } });
  assert.equal(result.response.status, 200);
}

async function signIn(email, password) {
  return mockRequest("/auth/v1/token?grant_type=password", { method: "POST", body: { email, password } });
}

before(async () => {
  mockServer = http.createServer((req, res) => {
    handleMockSupabase(req, res).catch(() => json(res, 500, { error: "mock failure" }));
  });
  const mockPort = await listen(mockServer);
  mockBaseUrl = `http://${HOST}:${mockPort}`;
  backendBaseUrl = `http://${HOST}:${await new Promise((resolve, reject) => {
    const probe = http.createServer();
    probe.once("error", reject);
    probe.listen(0, HOST, () => {
      const port = probe.address().port;
      probe.close((error) => error ? reject(error) : resolve(port));
    });
  })}`;

  backendProcess = spawn(process.execPath, [path.join(ROOT, "server.js")], {
    cwd: ROOT,
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      NODE_ENV: "test",
      HOST,
      PORT: new URL(backendBaseUrl).port,
      TRUST_PROXY: "1",
      SUPABASE_URL: mockBaseUrl,
      SUPABASE_PUBLISHABLE_KEY: MOCK_PUBLIC_KEY,
      SUPABASE_SECRET_KEY: MOCK_SERVER_SECRET,
      SUPABASE_ADMIN_EMAIL: ADMIN_EMAIL,
      FRONTEND_ORIGIN: "https://hugobigou68-boop.github.io",
      CLOUDFLARE_ACCOUNT_ID: "",
      CLOUDFLARE_AUTH_TOKEN: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let startupOutput = "";
  backendProcess.stdout.on("data", (chunk) => { startupOutput += chunk.toString(); });
  backendProcess.stderr.on("data", (chunk) => { startupOutput += chunk.toString(); });
  backendProcess.on("exit", (code) => {
    if (code !== 0 && backendProcess.exitCode === null) backendProcess.exitCode = code;
  });
  try {
    await waitForBackend();
  } catch (error) {
    error.message += `\nBackend output: ${startupOutput}`;
    throw error;
  }
});

after(async () => {
  if (backendProcess && backendProcess.exitCode === null) {
    backendProcess.kill("SIGTERM");
    await new Promise((resolve) => backendProcess.once("exit", resolve));
  }
  if (mockServer?.listening) await new Promise((resolve) => mockServer.close(resolve));
});

test("mock Supabase email signup, session, pending approval, admin controls, ban, RLS, and frontend", async (t) => {
  const configResult = await backendRequest("/api/auth/config");
  assert.equal(configResult.response.status, 200);
  assert.deepEqual(configResult.body, {
    configured: true,
    url: mockBaseUrl,
    publishableKey: MOCK_PUBLIC_KEY,
  });
  assert.equal(JSON.stringify(configResult.body).includes(MOCK_SERVER_SECRET), false, "server credential must never be public");
  assert.equal(JSON.stringify(configResult.body).includes(ADMIN_EMAIL), false, "admin address must never be public");

  const member = await signup("member@example.test", "not-a-real-password");
  assert.equal(profiles.get(member.id).status, "pending", "signup trigger creates a pending profile");
  assert.equal(profiles.get(member.id).email_verified_at, null);
  const noSessionBeforeConfirmation = await signIn("member@example.test", "not-a-real-password");
  assert.equal(noSessionBeforeConfirmation.response.status, 400);

  const noAuthProfile = await backendRequest("/api/auth/profile");
  assert.equal(noAuthProfile.response.status, 401);
  const noAuthAdminList = await backendRequest("/api/admin/users");
  assert.equal(noAuthAdminList.response.status, 401);
  const noAuthAi = await backendRequest("/api/generate-outfits", {
    method: "POST",
    body: { wardrobe: [], context: "test", weather: "test" },
  });
  assert.equal(noAuthAi.response.status, 401, "unauthenticated AI API must be denied before any provider call");

  await confirmEmail(member.id);
  const memberSession = await signIn("member@example.test", "not-a-real-password");
  assert.equal(memberSession.response.status, 200);
  assert.ok(memberSession.body.access_token);
  const memberToken = memberSession.body.access_token;

  const pendingProfile = await backendRequest("/api/auth/profile", { token: memberToken });
  assert.equal(pendingProfile.response.status, 200);
  assert.equal(pendingProfile.body.status, "pending");
  assert.ok(pendingProfile.body.emailVerifiedAt);
  assert.equal(pendingProfile.body.isAdmin, false);

  const directClientRead = await mockRequest(`${PROFILES_PATH}?select=*`, {
    headers: { apikey: MOCK_PUBLIC_KEY, Authorization: `Bearer ${memberToken}` },
  });
  assert.equal(directClientRead.response.status, 403, "anon/authenticated clients cannot read access profiles directly");

  const admin = await signup(ADMIN_EMAIL, "admin-test-password");
  await confirmEmail(admin.id);
  const adminSession = await signIn(ADMIN_EMAIL, "admin-test-password");
  assert.equal(adminSession.response.status, 200);
  const adminToken = adminSession.body.access_token;
  const adminProfile = await backendRequest("/api/auth/profile", { token: adminToken });
  assert.equal(adminProfile.body.isAdmin, true);
  assert.equal(adminProfile.body.status, "approved");

  const list = await backendRequest("/api/admin/users", { token: adminToken });
  assert.equal(list.response.status, 200);
  assert.ok(list.body.users.some((user) => user.user_id === member.id));
  assert.equal(list.body.users.some((user) => user.user_id === admin.id), false, "admin account is omitted from mutable list");

  const memberCannotList = await backendRequest("/api/admin/users", { token: memberToken });
  assert.equal(memberCannotList.response.status, 403);
  const memberCannotApprove = await backendRequest(`/api/admin/users/${admin.id}/status`, {
    method: "POST",
    token: memberToken,
    body: { status: "approved" },
  });
  assert.equal(memberCannotApprove.response.status, 403);

  const unverified = await signup("unverified@example.test", "another-test-password");
  const approveUnverified = await backendRequest(`/api/admin/users/${unverified.id}/status`, {
    method: "POST",
    token: adminToken,
    body: { status: "approved" },
  });
  assert.equal(approveUnverified.response.status, 409, "admin cannot approve an unconfirmed address");

  const approveMember = await backendRequest(`/api/admin/users/${member.id}/status`, {
    method: "POST",
    token: adminToken,
    body: { status: "approved" },
  });
  assert.equal(approveMember.response.status, 200);
  assert.equal(approveMember.body.user.status, "approved");
  const approvedProfile = await backendRequest("/api/auth/profile", { token: memberToken });
  assert.equal(approvedProfile.body.status, "approved");

  const aiAfterApproval = await backendRequest("/api/generate-outfits", {
    method: "POST",
    token: memberToken,
    body: { wardrobe: [], context: "test", weather: "test" },
  });
  assert.equal(aiAfterApproval.response.status, 400, "approved session reaches normal API body validation without contacting Cloudflare");

  const selfBan = await backendRequest(`/api/admin/users/${admin.id}/status`, {
    method: "POST",
    token: adminToken,
    body: { status: "banned" },
  });
  assert.equal(selfBan.response.status, 400, "admin cannot lock out or mutate itself through this endpoint");
  const banMember = await backendRequest(`/api/admin/users/${member.id}/status`, {
    method: "POST",
    token: adminToken,
    body: { status: "banned" },
  });
  assert.equal(banMember.response.status, 200);
  assert.equal(banMember.body.user.status, "banned");
  const bannedProfile = await backendRequest("/api/auth/profile", { token: memberToken });
  assert.equal(bannedProfile.body.status, "banned");
  const bannedAi = await backendRequest("/api/analyze-garment", {
    method: "POST",
    token: memberToken,
    body: { mimeType: "image/jpeg", image: "AA==" },
  });
  assert.equal(bannedAi.response.status, 403, "ban is enforced by the server, not only the UI");

  const badToken = await backendRequest("/api/auth/profile", { token: "invalid-token" });
  assert.equal(badToken.response.status, 401);
  const invalidStatus = await backendRequest(`/api/admin/users/${unverified.id}/status`, {
    method: "POST",
    token: adminToken,
    body: { status: "owner" },
  });
  assert.equal(invalidStatus.response.status, 400);

  const preflight = await backendRequest("/api/auth/profile", {
    method: "OPTIONS",
    headers: {
      Origin: "https://hugobigou68-boop.github.io",
      "Sec-Fetch-Site": "cross-site",
      "Access-Control-Request-Method": "GET",
      "Access-Control-Request-Headers": "authorization",
    },
  });
  assert.equal(preflight.response.status, 204);
  assert.equal(preflight.response.headers.get("access-control-allow-origin"), "https://hugobigou68-boop.github.io");

  const migration = fs.readFileSync(path.join(ROOT, "supabase/migrations/20261228000100_aoutfia_access_profiles.sql"), "utf8");
  assert.match(migration, /enable row level security/i);
  assert.match(migration, /revoke all on table public\.aoutfia_access_profiles from public, anon, authenticated/i);
  assert.match(migration, /grant all on table public\.aoutfia_access_profiles to service_role/i);
  assert.match(migration, /after insert or update of email, email_confirmed_at on auth\.users/i);
  const rlsTest = fs.readFileSync(path.join(ROOT, "supabase/tests/aoutfia_access_profiles_rls.sql"), "utf8");
  assert.match(rlsTest, /select plan\(8\)/i);
  assert.match(rlsTest, /authenticated cannot approve themselves/i);

  for (const route of ["/", "/index.html", "/auth-client.js", "/auth.js", "/admin.html", "/admin.js", "/app.js", "/pwa-install.js", "/wardrobe-storage.js", "/cookie-consent.js", "/style.css", "/manifest.json", "/icons/icon-180.png", "/icons/icon-192.png", "/icons/icon-512.png", "/sw.js", "/confidentialite.html", "/cookies.html", "/legal.css"]) {
    const asset = await backendRequest(route);
    assert.equal(asset.response.status, 200, `static frontend route ${route} should be served`);
    if (route.endsWith(".html")) assert.equal(asset.response.headers.get("cache-control"), "no-cache", `${route} should be revalidated`);
  }
  const html = await (await fetch(`${backendBaseUrl}/index.html`)).text();
  assert.match(html, /id="auth-form"/);
  assert.match(html, /id="age-confirmation" type="checkbox" required/);
  assert.doesNotMatch(html, /<input\b[^>]*type="date"/i);
  assert.doesNotMatch(html, /id="age-confirmation"[^>]*\bname=/i);
  assert.match(html, /https:\/\/cdn\.jsdelivr\.net/);
  assert.doesNotMatch(html, /<script[^>]+src="app\.js"/);
  assert.match(html, /href="confidentialite\.html"/);
  assert.match(html, /href="cookies\.html"/);
  assert.match(html, /href="manifest\.json"/);
  assert.match(html, /apple-touch-icon/);
  assert.match(html, /id="install-app"/);
  assert.match(html, /pwa-install\.js/);
  assert.ok(html.indexOf("cookies.html") < html.indexOf('id="auth-form"'), "legal links appear before registration");
  assert.match(html, /Render[\s\S]*Cloudflare Workers AI/);
  assert.match(html, /Évite les visages et les documents contenant des informations sensibles/);
  assert.match(html, /La localisation n’est demandée qu’après ton clic/);
  assert.match(html, /id="btn-export-wardrobe"/);
  assert.match(html, /id="btn-clear-wardrobe"/);
  assert.match(html, /cookie-consent\.js/);
  const cookieScript = fs.readFileSync(path.join(ROOT, "cookie-consent.js"), "utf8");
  assert.match(cookieScript, /banner\.id = "preferences-cookies"/);
  assert.match(cookieScript, /outfia_info_banner_closed/);
  const privacyHtml = await (await fetch(`${backendBaseUrl}/confidentialite.html`)).text();
  assert.match(privacyHtml, /réservés aux personnes âgées d’au moins 15 ans/);
  assert.match(privacyHtml, /auto-déclaration, pas d’une vérification indépendante de l’âge/);
  const authJs = fs.readFileSync(path.join(ROOT, "auth.js"), "utf8");
  assert.match(authJs, /if \(!ageConfirmation\?\.checked\)/);
  assert.match(authJs, /Confirme que tu as 15 ans ou plus/);
  assert.match(privacyHtml, /outfia_info_banner_closed/);
  assert.doesNotMatch(privacyHtml, /aoutfia_notice_seen/);
  const cookiesHtml = await (await fetch(`${backendBaseUrl}/cookies.html`)).text();
  assert.match(cookiesHtml, /outfia_info_banner_closed/);
  assert.match(cookiesHtml, /href="\.\/#preferences-cookies"/);
  assert.doesNotMatch(cookiesHtml, /aoutfia_notice_seen/);
  assert.match(html, /migration explicitement choisie et contrôlée/);
  assert.doesNotMatch(html, /restent enregistrées sur cet appareil ; elles ne sont pas synchronisées/);
  const adminHtml = await (await fetch(`${backendBaseUrl}/admin.html`)).text();
  assert.match(adminHtml, /id="admin-panel"/);
  assert.match(adminHtml, /auth-client\.js/);
  assert.match(adminHtml, /href="confidentialite\.html"/);
  assert.match(adminHtml, /href="cookies\.html"/);
  assert.match(adminHtml, /cookie-consent\.js/);
  const appJs = fs.readFileSync(path.join(ROOT, "app.js"), "utf8");
  assert.doesNotMatch(appJs, /fetchWeather\(\);\s*$/m, "geolocation is not automatically requested on page load");
  assert.match(appJs, /wardrobeStorage\.clear\(localStorage, CURRENT_USER_ID\)/);
  assert.doesNotMatch(appJs, /localStorage\.(?:getItem|removeItem)\(["']outfia_wardrobe["']\)/);
  const serviceWorker = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  assert.match(serviceWorker, /outfia-v10-editorial/);
  assert.match(serviceWorker, /confidentialite\.html/);
  assert.match(serviceWorker, /icon-512\.png/);
  const manifestResponse = await fetch(`${backendBaseUrl}/manifest.json`);
  assert.match(manifestResponse.headers.get("content-type"), /application\/manifest\+json/);
  const manifest = await manifestResponse.json();
  assert.equal(manifest.start_url, "./index.html");
  assert.ok(manifest.icons.some((icon) => icon.sizes === "192x192"));
  assert.ok(manifest.icons.some((icon) => icon.sizes === "512x512"));
});
