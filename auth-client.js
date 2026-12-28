"use strict";

(() => {
  const API_BASE_URL = location.hostname === "hugobigou68-boop.github.io" ? "https://aoutfia.onrender.com" : "";

  async function initialize() {
    const response = await fetch(`${API_BASE_URL}/api/auth/config`, { cache: "no-store" });
    const config = await response.json().catch(() => ({}));
    if (!response.ok || !config.configured) {
      return { configured: false, message: config.message || "Supabase n’est pas encore configuré pour AoutfIA." };
    }
    if (!window.supabase || typeof window.supabase.createClient !== "function") {
      return { configured: false, message: "Le client de connexion n’a pas pu être chargé." };
    }

    const client = window.supabase.createClient(config.url, config.publishableKey, {
      auth: {
        autoRefreshToken: true,
        detectSessionInUrl: true,
        persistSession: true,
        flowType: "pkce",
      },
    });

    async function apiFetch(path, options = {}) {
      const { data, error } = await client.auth.getSession();
      if (error || !data.session?.access_token) throw new Error("Connecte-toi pour continuer.");
      const headers = new Headers(options.headers || {});
      headers.set("Authorization", `Bearer ${data.session.access_token}`);
      if (options.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
      const apiResponse = await fetch(`${API_BASE_URL}${path}`, { ...options, headers, cache: "no-store" });
      const payload = await apiResponse.json().catch(() => ({}));
      if (!apiResponse.ok) {
        const failure = new Error(payload.error || "La demande n’a pas abouti.");
        failure.status = apiResponse.status;
        throw failure;
      }
      return payload;
    }

    return { configured: true, client, apiBaseUrl: API_BASE_URL, apiFetch };
  }

  window.aoutfiaAuthReady = initialize().catch(() => ({
    configured: false,
    message: "Impossible de joindre le service de connexion. Réessaie plus tard.",
  }));
})();
