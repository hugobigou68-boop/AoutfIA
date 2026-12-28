"use strict";

(async () => {
  const authGate = document.getElementById("auth-gate");
  const form = document.getElementById("auth-form");
  const title = document.getElementById("auth-title");
  const submitButton = document.getElementById("auth-submit");
  const switchButton = document.getElementById("auth-switch");
  const ageConfirmation = document.getElementById("age-confirmation");
  const status = document.getElementById("auth-status");
  const accountState = document.getElementById("account-state");
  const appShell = document.getElementById("app-shell");
  const bottomNav = document.getElementById("bottom-nav");
  const accountTools = document.getElementById("account-tools");
  const userEmail = document.getElementById("user-email");
  const adminLink = document.getElementById("admin-link");
  const signOutButton = document.getElementById("sign-out");
  const retryButton = document.getElementById("check-access");
  let signUpMode = true;
  let auth = null;
  let appLoaded = false;
  let activeUserId = null;

  function setMessage(message, kind = "info") {
    status.textContent = message;
    status.dataset.kind = kind;
  }

  function setAccountMessage(message, kind = "info") {
    const accountMessage = document.getElementById("account-status-message");
    accountMessage.textContent = message;
    accountMessage.dataset.kind = kind;
  }

  function setMode(isSignUp) {
    signUpMode = isSignUp;
    title.textContent = isSignUp ? "Créer mon compte" : "Me connecter";
    submitButton.textContent = isSignUp ? "Créer mon compte" : "Connexion";
    switchButton.textContent = isSignUp ? "J’ai déjà un compte" : "Créer un compte";
    setMessage("");
  }

  function showGate(message, kind = "info") {
    authGate.hidden = false;
    appShell.hidden = true;
    bottomNav.hidden = true;
    accountTools.hidden = true;
    accountState.hidden = true;
    adminLink.hidden = true;
    setMessage(message, kind);
  }

  async function showApplication(profile) {
    if (activeUserId && activeUserId !== profile.user.id) {
      location.reload();
      return;
    }
    activeUserId = profile.user.id;
    window.aoutfiaCurrentUserId = profile.user.id;
    authGate.hidden = true;
    accountState.hidden = true;
    accountTools.hidden = false;
    appShell.hidden = false;
    bottomNav.hidden = false;
    userEmail.textContent = profile.user.email;
    adminLink.hidden = !profile.isAdmin;
    if (!appLoaded) {
      await import("./app.js");
      appLoaded = true;
    }
  }

  async function checkAccess() {
    if (!auth?.configured) return;
    const { data, error } = await auth.client.auth.getSession();
    if (error || !data.session) {
      showGate("Connecte-toi ou crée un compte pour continuer.");
      return;
    }
    if (!ageConfirmation?.checked) {
      setMode(false);
      showGate("AoutfIA est réservé aux personnes âgées de 15 ans ou plus. Confirme ci-dessus pour continuer.", "pending");
      return;
    }

    authGate.hidden = true;
    accountTools.hidden = false;
    accountState.hidden = false;
    appShell.hidden = true;
    bottomNav.hidden = true;
    userEmail.textContent = data.session.user?.email || "Compte connecté";
    try {
      const profile = await auth.apiFetch("/api/auth/profile");
      if (profile.status === "approved") {
        await showApplication(profile);
      } else if (profile.status === "banned") {
        setAccountMessage("Ce compte est suspendu et ne peut pas accéder à AoutfIA.", "error");
      } else {
        setAccountMessage("Adresse confirmée. Ta demande d’accès attend la validation de l’administrateur.", "pending");
      }
    } catch (error) {
      setAccountMessage(error.message || "Impossible de vérifier ton accès. Réessaie.", "error");
    }
  }

  switchButton.addEventListener("click", () => setMode(!signUpMode));
  ageConfirmation?.addEventListener("change", () => {
    if (ageConfirmation.checked) checkAccess();
  });
  retryButton.addEventListener("click", checkAccess);
  signOutButton.addEventListener("click", async () => {
    if (auth?.client) await auth.client.auth.signOut({ scope: "local" });
    showGate("Tu es déconnecté.");
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!auth?.configured) return;
    if (!ageConfirmation?.checked) {
      ageConfirmation?.focus();
      setMessage("Confirme que tu as 15 ans ou plus pour créer un compte ou te connecter.", "error");
      return;
    }
    const email = document.getElementById("auth-email").value.trim();
    const password = document.getElementById("auth-password").value;
    submitButton.disabled = true;
    setMessage(signUpMode ? "Création du compte…" : "Connexion…");
    try {
      if (signUpMode) {
        const redirectTo = `${location.origin}${location.pathname}`;
        const { data, error } = await auth.client.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: redirectTo },
        });
        if (error) throw error;
        if (data.session) {
          await checkAccess();
        } else {
          setMessage("Compte créé. Vérifie ton adresse avec le lien reçu par email ; l’accès sera ensuite soumis à validation.", "pending");
          form.reset();
        }
      } else {
        const { error } = await auth.client.auth.signInWithPassword({ email, password });
        if (error) throw error;
        await checkAccess();
      }
    } catch (error) {
      setMessage(error.message || "La connexion a échoué. Vérifie les informations et réessaie.", "error");
    } finally {
      submitButton.disabled = false;
    }
  });

  auth = await window.aoutfiaAuthReady;
  if (!auth?.configured) {
    form.querySelectorAll("input, button[type='submit']").forEach((field) => { field.disabled = true; });
    switchButton.disabled = true;
    showGate(auth?.message || "Supabase n’est pas encore configuré pour AoutfIA.", "pending");
    return;
  }

  auth.client.auth.onAuthStateChange((event, session) => {
    if (activeUserId && (event === "SIGNED_OUT" || session?.user?.id !== activeUserId)) location.reload();
  });

  setMode(true);
  await checkAccess();
})();
