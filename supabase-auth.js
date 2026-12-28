"use strict";

const PROFILE_TABLE = "aoutfia_access_profiles";

class SupabaseAuthError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function settings() {
  const url = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const publishableKey = (process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || "").trim();
  const secretKey = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  const adminEmail = (process.env.SUPABASE_ADMIN_EMAIL || "").trim().toLocaleLowerCase("fr");
  let validUrl = false;
  try {
    const parsed = new URL(url);
    validUrl = parsed.protocol === "https:" || ["localhost", "127.0.0.1"].includes(parsed.hostname);
  } catch {}
  return { url, publishableKey, secretKey, adminEmail, configured: validUrl && !!publishableKey && !!secretKey && !!adminEmail };
}

function publicConfig() {
  const config = settings();
  if (!config.configured) {
    return { configured: false, message: "Supabase n’est pas encore configuré pour AoutfIA." };
  }
  return { configured: true, url: config.url, publishableKey: config.publishableKey };
}

function parseJsonResponse(text) {
  try { return text ? JSON.parse(text) : null; } catch { return null; }
}

async function callSupabase(path, { method = "GET", body, accessToken, useSecret = false, prefer } = {}) {
  const config = settings();
  if (!config.configured) throw new SupabaseAuthError(503, "Le service de connexion n’est pas configuré côté serveur.");
  const key = useSecret ? config.secretKey : config.publishableKey;
  const headers = { apikey: key, Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (prefer) headers.Prefer = prefer;
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  else if (useSecret && config.secretKey.startsWith("eyJ")) headers.Authorization = `Bearer ${config.secretKey}`;

  let response;
  try {
    response = await fetch(`${config.url}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    throw new SupabaseAuthError(503, "Le service de connexion est momentanément indisponible.");
  }
  const text = await response.text();
  const data = parseJsonResponse(text);
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new SupabaseAuthError(401, "La session n’est plus valide. Reconnecte-toi.");
    }
    throw new SupabaseAuthError(503, "La configuration Supabase doit être vérifiée côté serveur.");
  }
  return data;
}

function getBearer(req) {
  const value = req.headers.authorization;
  const match = typeof value === "string" ? /^Bearer\s+(.+)$/i.exec(value) : null;
  if (!match || match[1].length > 8192) throw new SupabaseAuthError(401, "Connecte-toi pour continuer.");
  return match[1];
}

async function getUser(req) {
  const token = getBearer(req);
  const data = await callSupabase("/auth/v1/user", { accessToken: token });
  if (!data || typeof data.id !== "string" || typeof data.email !== "string") {
    throw new SupabaseAuthError(401, "La session n’est plus valide. Reconnecte-toi.");
  }
  return { token, user: data };
}

async function readProfile(user) {
  const select = "user_id,email,status,email_verified_at,created_at";
  const query = new URLSearchParams({ user_id: `eq.${user.id}`, select, limit: "1" });
  let rows = await callSupabase(`/rest/v1/${PROFILE_TABLE}?${query}`, { useSecret: true });
  if (!Array.isArray(rows)) throw new SupabaseAuthError(503, "La table de gestion des accès Supabase doit être installée.");

  if (rows.length === 0) {
    await callSupabase(`/rest/v1/${PROFILE_TABLE}?on_conflict=user_id`, {
      method: "POST",
      useSecret: true,
      prefer: "resolution=ignore-duplicates,return=minimal",
      body: {
        user_id: user.id,
        email: user.email,
        status: "pending",
        email_verified_at: user.email_confirmed_at || null,
      },
    });
    rows = await callSupabase(`/rest/v1/${PROFILE_TABLE}?${query}`, { useSecret: true });
  }

  if (!Array.isArray(rows) || !rows[0]) throw new SupabaseAuthError(503, "Le profil d’accès Supabase n’a pas pu être chargé.");
  const profile = rows[0];
  const isAdmin = user.email.toLocaleLowerCase("fr") === settings().adminEmail && !!(user.email_confirmed_at || profile.email_verified_at);
  return {
    user: { id: user.id, email: user.email },
    status: isAdmin ? "approved" : profile.status,
    emailVerifiedAt: profile.email_verified_at || user.email_confirmed_at || null,
    isAdmin,
  };
}

async function authorizedProfile(req) {
  const { user } = await getUser(req);
  return { rawUser: user, profile: await readProfile(user) };
}

async function requireApproved(req) {
  const { profile } = await authorizedProfile(req);
  if (!profile.isAdmin && profile.status !== "approved") {
    const message = profile.status === "banned"
      ? "Ce compte est suspendu et ne peut pas utiliser AoutfIA."
      : "Ton compte attend encore l’approbation de l’administrateur.";
    throw new SupabaseAuthError(403, message);
  }
  return profile;
}

async function requireAdmin(req) {
  const { rawUser, profile } = await authorizedProfile(req);
  if (!profile.isAdmin) throw new SupabaseAuthError(403, "Accès réservé à l’administrateur.");
  return { rawUser, profile };
}

function isAuthRoute(pathname) {
  return pathname === "/api/auth/config" || pathname === "/api/auth/profile" || pathname === "/api/admin/users" || /^\/api\/admin\/users\/[^/]+\/status$/.test(pathname);
}

async function handleRoute(req, pathname, body = {}) {
  if (pathname === "/api/auth/config" && req.method === "GET") return publicConfig();

  if (pathname === "/api/auth/profile" && req.method === "GET") {
    const { profile } = await authorizedProfile(req);
    return profile;
  }

  if (pathname === "/api/admin/users" && req.method === "GET") {
    const { rawUser } = await requireAdmin(req);
    const query = new URLSearchParams({ select: "user_id,email,status,email_verified_at,created_at", order: "created_at.desc", limit: "200" });
    const users = await callSupabase(`/rest/v1/${PROFILE_TABLE}?${query}`, { useSecret: true });
    if (!Array.isArray(users)) throw new SupabaseAuthError(503, "La liste des comptes n’a pas pu être chargée.");
    return { users: users.filter((item) => item.user_id !== rawUser.id) };
  }

  const match = /^\/api\/admin\/users\/([0-9a-f-]{36})\/status$/i.exec(pathname);
  if (match && req.method === "POST") {
    const { rawUser } = await requireAdmin(req);
    const userId = match[1];
    const nextStatus = body && body.status;
    if (userId === rawUser.id) throw new SupabaseAuthError(400, "Le compte administrateur ne peut pas être modifié ici.");
    if (!['approved', 'banned'].includes(nextStatus)) throw new SupabaseAuthError(400, "Statut demandé invalide.");

    const filter = new URLSearchParams({ user_id: `eq.${userId}`, select: "user_id,email,status,email_verified_at" });
    const current = await callSupabase(`/rest/v1/${PROFILE_TABLE}?${filter}`, { useSecret: true });
    if (!Array.isArray(current) || !current[0]) throw new SupabaseAuthError(404, "Ce compte est introuvable.");
    if (current[0].email.toLocaleLowerCase("fr") === settings().adminEmail) {
      throw new SupabaseAuthError(400, "Le compte administrateur ne peut pas être modifié ici.");
    }
    if (nextStatus === "approved" && !current[0].email_verified_at) {
      throw new SupabaseAuthError(409, "L’utilisateur doit d’abord confirmer son adresse email.");
    }

    const updated = await callSupabase(`/rest/v1/${PROFILE_TABLE}?user_id=eq.${encodeURIComponent(userId)}`, {
      method: "PATCH",
      useSecret: true,
      prefer: "return=representation",
      body: { status: nextStatus, updated_at: new Date().toISOString() },
    });
    if (!Array.isArray(updated) || !updated[0]) throw new SupabaseAuthError(404, "Ce compte n’a pas été modifié.");
    return { user: updated[0] };
  }

  throw new SupabaseAuthError(404, "Route introuvable.");
}

module.exports = { SupabaseAuthError, handleRoute, isAuthRoute, requireApproved };
