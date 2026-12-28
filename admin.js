"use strict";

(async () => {
  const status = document.getElementById("admin-status");
  const panel = document.getElementById("admin-panel");
  const list = document.getElementById("admin-users");
  const refresh = document.getElementById("admin-refresh");
  let auth;

  function setStatus(message, kind = "info") {
    status.textContent = message;
    status.dataset.kind = kind;
  }

  function actionButton(label, className, action) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.textContent = label;
    button.addEventListener("click", action);
    return button;
  }

  async function updateStatus(user, nextStatus) {
    const isBan = nextStatus === "banned";
    const prompt = isBan
      ? `Suspendre l’accès de ${user.email} à AoutfIA ?`
      : `Autoriser l’accès de ${user.email} à AoutfIA ?`;
    if (!window.confirm(prompt)) return;
    try {
      await auth.apiFetch(`/api/admin/users/${encodeURIComponent(user.user_id)}/status`, {
        method: "POST",
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadUsers();
      setStatus(isBan ? "Accès suspendu." : "Accès approuvé.", "success");
    } catch (error) {
      setStatus(error.message || "La modification n’a pas abouti.", "error");
    }
  }

  function renderUsers(users) {
    list.replaceChildren();
    if (!users.length) {
      const empty = document.createElement("p");
      empty.className = "muted";
      empty.textContent = "Aucune autre demande pour le moment.";
      list.append(empty);
      return;
    }

    users.forEach((user) => {
      const row = document.createElement("article");
      row.className = "admin-user";
      const info = document.createElement("div");
      const email = document.createElement("strong");
      email.textContent = user.email || "Adresse non disponible";
      const detail = document.createElement("p");
      detail.className = "muted";
      const verified = user.email_verified_at ? "email confirmé" : "email à confirmer";
      const created = user.created_at ? new Date(user.created_at).toLocaleDateString("fr-FR") : "date inconnue";
      detail.textContent = `${verified} · inscrit le ${created}`;
      info.append(email, detail);

      const controls = document.createElement("div");
      controls.className = "admin-actions";
      const badge = document.createElement("span");
      badge.className = `status-badge status-${user.status}`;
      badge.textContent = user.status === "approved" ? "Approuvé" : user.status === "banned" ? "Banni" : "En attente";
      controls.append(badge);
      if (user.email_verified_at && user.status !== "approved") {
        controls.append(actionButton("Approuver", "btn-primary btn-compact", () => updateStatus(user, "approved")));
      }
      if (user.status !== "banned") {
        controls.append(actionButton("Bannir", "btn-danger btn-compact", () => updateStatus(user, "banned")));
      } else {
        controls.append(actionButton("Réactiver", "btn-secondary btn-compact", () => updateStatus(user, "approved")));
      }
      row.append(info, controls);
      list.append(row);
    });
  }

  async function loadUsers() {
    if (!auth?.configured) return;
    refresh.disabled = true;
    setStatus("Chargement des comptes…");
    try {
      const data = await auth.apiFetch("/api/admin/users");
      renderUsers(data.users || []);
      panel.hidden = false;
      setStatus(`Connecté comme administrateur · ${data.users.length} compte(s).`, "success");
    } catch (error) {
      panel.hidden = true;
      setStatus(error.message || "Impossible de charger les comptes.", "error");
    } finally {
      refresh.disabled = false;
    }
  }

  refresh.addEventListener("click", loadUsers);
  auth = await window.aoutfiaAuthReady;
  if (!auth?.configured) {
    setStatus(auth?.message || "Supabase n’est pas configuré.", "pending");
    return;
  }
  const { data, error } = await auth.client.auth.getSession();
  if (error || !data.session) {
    setStatus("Connecte-toi d’abord à AoutfIA avec le compte administrateur.", "error");
    return;
  }
  await loadUsers();
})();
