"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { isIP } = require("node:net");
const authApi = require("./supabase-auth.js");

function loadLocalEnvFile() {
  let contents;
  try {
    contents = fs.readFileSync(path.join(__dirname, ".env"), "utf8");
  } catch {
    return;
  }
  for (const line of contents.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator < 1) continue;
    const key = trimmed.slice(0, separator).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key) || Object.hasOwn(process.env, key)) continue;
    let value = trimmed.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

loadLocalEnvFile();

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";
const MAX_BODY_BYTES = 6 * 1024 * 1024;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const RATE_LIMIT = 15;
const RATE_WINDOW_MS = 60 * 1000;
const CLOUDFLARE_MODEL_ID = "@cf/google/gemma-4-26b-a4b-it";
const CLOUDFLARE_API_BASE = "https://api.cloudflare.com/client/v4/accounts";
const ROOT = __dirname;

const STATIC_FILES = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/pwa-install.js", ["pwa-install.js", "text/javascript; charset=utf-8"]],
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
  ["/auth-client.js", ["auth-client.js", "text/javascript; charset=utf-8"]],
  ["/auth.js", ["auth.js", "text/javascript; charset=utf-8"]],
  ["/admin.html", ["admin.html", "text/html; charset=utf-8"]],
  ["/admin.js", ["admin.js", "text/javascript; charset=utf-8"]],
  ["/cookie-consent.js", ["cookie-consent.js", "text/javascript; charset=utf-8"]],
  ["/confidentialite.html", ["confidentialite.html", "text/html; charset=utf-8"]],
  ["/cookies.html", ["cookies.html", "text/html; charset=utf-8"]],
  ["/legal.css", ["legal.css", "text/css; charset=utf-8"]],
  ["/wardrobe-storage.js", ["wardrobe-storage.js", "text/javascript; charset=utf-8"]],
  ["/style.css", ["style.css", "text/css; charset=utf-8"]],
  ["/manifest.json", ["manifest.json", "application/manifest+json; charset=utf-8"]],
  ["/icons/icon-180.png", ["icons/icon-180.png", "image/png"]],
  ["/icons/icon-192.png", ["icons/icon-192.png", "image/png"]],
  ["/icons/icon-512.png", ["icons/icon-512.png", "image/png"]],
  ["/sw.js", ["sw.js", "text/javascript; charset=utf-8"]],
]);

const rateBuckets = new Map();
let lastRateCleanup = 0;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function sendJson(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

function setSecurityHeaders(res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "geolocation=(self), camera=(self)");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; base-uri 'self'; connect-src 'self' https://api.open-meteo.com https://aoutfia.onrender.com https://*.supabase.co; font-src 'self'; form-action 'self'; frame-ancestors 'none'; img-src 'self' data: blob:; object-src 'none'; script-src 'self' https://cdn.jsdelivr.net; style-src 'self'"
  );
}

function getClientIp(req) {
  if (process.env.RENDER === "true") {
    for (const header of ["true-client-ip", "cf-connecting-ip"]) {
      const candidate = req.headers[header];
      if (typeof candidate === "string" && isIP(candidate.trim())) return candidate.trim();
    }
  }
  if (process.env.TRUST_PROXY === "1") {
    const forwarded = req.headers["x-forwarded-for"];
    const candidate = typeof forwarded === "string" ? forwarded.split(",")[0].trim() : "";
    if (isIP(candidate)) return candidate;
  }
  return req.socket.remoteAddress || "unknown";
}

function applyRateLimit(req, res) {
  const now = Date.now();
  if (now - lastRateCleanup > RATE_WINDOW_MS) {
    for (const [ip, bucket] of rateBuckets) {
      if (now - bucket.startedAt >= RATE_WINDOW_MS) rateBuckets.delete(ip);
    }
    lastRateCleanup = now;
  }

  const ip = getClientIp(req);
  let bucket = rateBuckets.get(ip);
  if (!bucket || now - bucket.startedAt >= RATE_WINDOW_MS) {
    bucket = { startedAt: now, count: 0 };
    rateBuckets.set(ip, bucket);
  }
  bucket.count += 1;

  res.setHeader("RateLimit-Limit", String(RATE_LIMIT));
  res.setHeader("RateLimit-Remaining", String(Math.max(0, RATE_LIMIT - bucket.count)));
  if (bucket.count > RATE_LIMIT) {
    const retryAfter = Math.max(1, Math.ceil((RATE_WINDOW_MS - (now - bucket.startedAt)) / 1000));
    res.setHeader("Retry-After", String(retryAfter));
    throw new HttpError(429, "Trop de demandes. Réessaie dans une minute.");
  }
}

function checkRequestOrigin(req) {
  const origin = req.headers.origin;
  const allowedOrigin = process.env.FRONTEND_ORIGIN || "";
  if (!origin) {
    if (req.headers["sec-fetch-site"] === "cross-site") throw new HttpError(403, "Requête refusée.");
    return false;
  }
  try {
    const originUrl = new URL(origin);
    if (origin === allowedOrigin && originUrl.protocol === "https:" && originUrl.origin === origin) return true;
    if (req.headers["sec-fetch-site"] === "cross-site" || originUrl.host !== req.headers.host || !["http:", "https:"].includes(originUrl.protocol)) {
      throw new HttpError(403, "Requête refusée.");
    }
    return false;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(403, "Requête refusée.");
  }
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;

    req.on("data", (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        settled = true;
        req.resume();
        reject(new HttpError(413, "La requête est trop volumineuse."));
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      if (settled) return;
      settled = true;
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(JSON.parse(raw));
      } catch {
        reject(new HttpError(400, "La requête JSON est invalide."));
      }
    });

    req.on("error", () => {
      if (!settled) reject(new HttpError(400, "La requête n’a pas pu être lue."));
    });
  });
}

function cleanText(value, maxLength, label) {
  if (typeof value !== "string") throw new HttpError(400, `Champ invalide : ${label}.`);
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  if (!cleaned || cleaned.length > maxLength) throw new HttpError(400, `Champ invalide : ${label}.`);
  return cleaned;
}

function validateImage(body) {
  if (!body || typeof body !== "object") throw new HttpError(400, "Image invalide.");
  const mimeType = body.mimeType;
  if (!["image/jpeg", "image/png", "image/webp"].includes(mimeType)) {
    throw new HttpError(400, "Format refusé. Utilise une image JPEG, PNG ou WebP.");
  }
  const encoded = body.image;
  if (typeof encoded !== "string" || encoded.length > Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 8) {
    throw new HttpError(413, "Image trop volumineuse.");
  }
  const base64 = encoded.replace(/^data:image\/(?:jpeg|png|webp);base64,/i, "");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) throw new HttpError(400, "Image invalide.");
  const bytes = Buffer.from(base64, "base64");
  if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES || bytes.toString("base64").replace(/=+$/, "") !== base64.replace(/=+$/, "")) {
    throw new HttpError(400, "Image invalide ou trop volumineuse.");
  }
  return { mimeType, base64 };
}

function parseModelJson(text) {
  if (typeof text !== "string") throw new Error("Réponse IA vide");
  const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  return JSON.parse(cleaned);
}

async function callCloudflare(prompt, image) {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const authToken = process.env.CLOUDFLARE_AUTH_TOKEN;
  if (!accountId || !authToken) throw new HttpError(503, "Le service IA n’est pas encore configuré côté serveur.");

  const userContent = image
    ? [
        { type: "text", text: prompt },
        { type: "image_url", image_url: { url: `data:${image.mimeType};base64,${image.base64}` } },
      ]
    : prompt;
  const input = {
    model: CLOUDFLARE_MODEL_ID,
    messages: [
      { role: "system", content: "Tu es un assistant de mode. Réponds en français et respecte exactement le format demandé." },
      { role: "user", content: userContent },
    ],
    temperature: 0.4,
    max_completion_tokens: 1024,
    chat_template_kwargs: { enable_thinking: false },
    response_format: { type: "json_object" },
  };

  let response;
  try {
    response = await fetch(`${CLOUDFLARE_API_BASE}/${encodeURIComponent(accountId)}/ai/v1/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(45000),
    });
  } catch (error) {
    if (error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new HttpError(504, "L’analyse a pris trop de temps. Réessaie.");
    }
    throw new HttpError(502, "Le service IA est momentanément indisponible.");
  }

  if (!response.ok) {
    if (response.status === 429) throw new HttpError(503, "Le service IA est temporairement limité. Réessaie plus tard.");
    throw new HttpError(502, "Le service IA n’a pas pu traiter la demande.");
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new HttpError(502, "Réponse invalide du service IA.");
  }
  const result = data?.result;
  const choiceText = data?.choices?.[0]?.message?.content ?? result?.choices?.[0]?.message?.content;
  const text = typeof choiceText === "string" ? choiceText : typeof result?.response === "string" ? result.response : typeof result === "string" ? result : "";
  try {
    return parseModelJson(text);
  } catch {
    throw new HttpError(502, "La réponse du service IA n’a pas pu être lue.");
  }
}

const CATEGORIES = new Set(["haut", "bas", "manteau", "chaussures"]);
const STYLES = new Set(["décontracté", "chic", "sport"]);
const SEASONS = new Set(["été", "hiver", "mi-saison", "toutes"]);

function validateGarment(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new HttpError(502, "Réponse IA invalide.");
  const name = cleanText(value.name, 80, "name");
  const category = cleanText(value.category, 30, "category").toLowerCase();
  const color = cleanText(value.color, 40, "color");
  const style = cleanText(value.style, 30, "style").toLowerCase();
  const season = cleanText(value.season, 30, "season").toLowerCase();
  if (!CATEGORIES.has(category) || !STYLES.has(style) || !SEASONS.has(season)) {
    throw new HttpError(502, "Réponse IA invalide.");
  }
  return { name, category, color, style, season };
}

function validateWardrobe(value) {
  if (!Array.isArray(value) || value.length < 2 || value.length > 50) {
    throw new HttpError(400, "La garde-robe doit contenir entre 2 et 50 vêtements.");
  }
  return value.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) throw new HttpError(400, "Vêtement invalide.");
    return {
      name: cleanText(item.name, 80, "name"),
      category: cleanText(item.category, 30, "category"),
      color: cleanText(item.color, 40, "color"),
      style: cleanText(item.style, 30, "style"),
      season: cleanText(item.season, 30, "season"),
    };
  });
}

async function analyzeGarment(body) {
  const image = validateImage(body);
  const prompt = `Analyse le vêtement montré sur la photo. Réponds en JSON avec ces champs : name (nom court), category (une valeur parmi haut, bas, manteau, chaussures), color (couleur principale), style (une valeur parmi décontracté, chic, sport), season (une valeur parmi été, hiver, mi-saison, toutes).`;
  return validateGarment(await callCloudflare(prompt, image));
}

async function generateOutfits(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "Requête invalide.");
  const wardrobe = validateWardrobe(body.wardrobe);
  const counts = new Map();
  for (const item of wardrobe) {
    const key = item.name.toLocaleLowerCase("fr");
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  // Réserver les noms existants évite aussi la collision avec un nom déjà parenthésé.
  const usedNames = new Set(wardrobe.map((item) => item.name.toLocaleLowerCase("fr")));
  const namedWardrobe = wardrobe.map((item) => {
    if (counts.get(item.name.toLocaleLowerCase("fr")) === 1) return item;
    const base = `${item.name} (${item.color})`;
    let name = base;
    let suffix = 2;
    while (usedNames.has(name.toLocaleLowerCase("fr"))) name = `${base} #${suffix++}`;
    usedNames.add(name.toLocaleLowerCase("fr"));
    return { ...item, name };
  });
  const context = typeof body.context === "string" ? body.context.trim().slice(0, 300) : "Journée classique";
  const prompt = `Tu es un styliste personnel. Propose exactement 2 tenues adaptées à la météo et au contexte. Utilise uniquement les noms fournis et recopie-les exactement, y compris les couleurs et numéros éventuels. Réponds en JSON objet sous cette forme exacte : {"outfits":[{"title":"...","items":["nom exact"],"reason":"..."},{"title":"...","items":["nom exact"],"reason":"..."}]}.\nMétéo : ${cleanText(body.weather || "Météo inconnue", 200, "weather")}\nContexte : ${context || "Journée classique"}\nGarde-robe : ${JSON.stringify(namedWardrobe)}`;
  const result = (await callCloudflare(prompt))?.outfits;
  if (!Array.isArray(result) || result.length !== 2) throw new HttpError(502, "Réponse IA invalide.");

  const allowedNames = new Map(namedWardrobe.map((item) => [item.name.toLocaleLowerCase("fr"), item.name]));
  return result.map((outfit) => {
    if (!outfit || typeof outfit !== "object" || Array.isArray(outfit) || !Array.isArray(outfit.items)) {
      throw new HttpError(502, "Réponse IA invalide.");
    }
    const items = outfit.items
      .filter((item) => typeof item === "string")
      .map((item) => allowedNames.get(item.trim().toLocaleLowerCase("fr")))
      .filter(Boolean)
      .slice(0, 8);
    if (items.length === 0) throw new HttpError(502, "Réponse IA invalide.");
    return {
      title: cleanText(outfit.title, 80, "title"),
      items,
      reason: cleanText(outfit.reason, 300, "reason"),
    };
  });
}

async function handleApi(req, res, pathname) {
  res.setHeader("Vary", "Origin");
  const corsAllowed = checkRequestOrigin(req);
  if (corsAllowed) {
    res.setHeader("Access-Control-Allow-Origin", req.headers.origin);
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  }
  if (req.method === "OPTIONS" && corsAllowed) {
    const requestedMethod = req.headers["access-control-request-method"];
    const requestedHeaders = (req.headers["access-control-request-headers"] || "").toLowerCase().split(",").map((v) => v.trim()).filter(Boolean);
    if (!["GET", "POST"].includes(requestedMethod) || requestedHeaders.some((v) => !["authorization", "content-type"].includes(v))) {
      throw new HttpError(403, "Requête refusée.");
    }
    res.writeHead(204, { "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Max-Age": "600" });
    return res.end();
  }

  if (authApi.isAuthRoute(pathname)) {
    const isPublicConfig = pathname === "/api/auth/config" && req.method === "GET";
    const isReadRoute = ["/api/auth/profile", "/api/admin/users"].includes(pathname) && req.method === "GET";
    const isAdminUpdate = /^\/api\/admin\/users\/[^/]+\/status$/.test(pathname) && req.method === "POST";
    if (!isPublicConfig && !isReadRoute && !isAdminUpdate) {
      res.setHeader("Allow", pathname === "/api/auth/config" || pathname === "/api/auth/profile" || pathname === "/api/admin/users" ? "GET, OPTIONS" : "POST, OPTIONS");
      return sendJson(res, 405, { error: "Méthode non autorisée." });
    }
    applyRateLimit(req, res);
    let body = {};
    if (isAdminUpdate) {
      const contentType = (req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
      if (contentType !== "application/json") throw new HttpError(415, "Envoie une requête JSON.");
      body = await readJson(req);
    }
    return sendJson(res, 200, await authApi.handleRoute(req, pathname, body));
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST, OPTIONS");
    return sendJson(res, 405, { error: "Méthode non autorisée." });
  }
  applyRateLimit(req, res);
  const contentType = (req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") throw new HttpError(415, "Envoie une requête JSON.");
  const body = await readJson(req);
  await authApi.requireApproved(req);

  if (pathname === "/api/analyze-garment") {
    return sendJson(res, 200, await analyzeGarment(body));
  }
  if (pathname === "/api/generate-outfits") {
    return sendJson(res, 200, { outfits: await generateOutfits(body) });
  }
  return sendJson(res, 404, { error: "Route introuvable." });
}

function serveStatic(req, res, pathname) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    return sendJson(res, 405, { error: "Méthode non autorisée." });
  }
  const entry = STATIC_FILES.get(pathname);
  if (!entry) return sendJson(res, 404, { error: "Page introuvable." });
  const filePath = path.join(ROOT, entry[0]);
  let contents;
  try {
    contents = fs.readFileSync(filePath);
  } catch {
    return sendJson(res, 404, { error: "Page introuvable." });
  }
  res.writeHead(200, {
    "Content-Type": entry[1],
    "Cache-Control": pathname === "/sw.js" || pathname === "/" || pathname.endsWith(".html") ? "no-cache" : "public, max-age=3600",
    "Content-Length": contents.length,
  });
  res.end(req.method === "HEAD" ? undefined : contents);
}

const server = http.createServer(async (req, res) => {
  setSecurityHeaders(res);
  let pathname;
  try {
    pathname = new URL(req.url, `http://${req.headers.host || "localhost"}`).pathname;
  } catch {
    return sendJson(res, 400, { error: "URL invalide." });
  }

  if (pathname.startsWith("/api/")) {
    try {
      await handleApi(req, res, pathname);
    } catch (error) {
      const isAuthError = error instanceof authApi.SupabaseAuthError;
      const status = error instanceof HttpError || isAuthError ? error.status : 502;
      const message = error instanceof HttpError || isAuthError ? error.message : "Le service IA est momentanément indisponible.";
      if (!(error instanceof HttpError) && !isAuthError) console.error("API request failed:", error.name || "Error");
      if (!res.headersSent) sendJson(res, status, { error: message });
      else res.end();
    }
    return;
  }

  serveStatic(req, res, pathname);
});

server.listen(PORT, HOST, () => {
  console.log(`AoutfIA écoute sur http://${HOST}:${PORT}`);
  if (!process.env.CLOUDFLARE_ACCOUNT_ID || !process.env.CLOUDFLARE_AUTH_TOKEN) {
    console.warn("CLOUDFLARE_ACCOUNT_ID et/ou CLOUDFLARE_AUTH_TOKEN ne sont pas définis : les routes IA répondront avec un message de configuration.");
  }
  if (process.env.SUPABASE_CONFIG_DIAGNOSTICS === "1") {
    void authApi.runConfigurationDiagnostics()
      .then((result) => console.info("Supabase configuration diagnostic:", JSON.stringify(result)))
      .catch(() => console.info("Supabase configuration diagnostic:", JSON.stringify({ completed: false })));
  }
});
