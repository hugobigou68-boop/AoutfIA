"use strict";

(() => {
  const button = document.getElementById("install-app");
  const status = document.getElementById("install-app-status");
  if (!button || !status) return;

  let deferredPrompt = null;
  const userAgent = navigator.userAgent || "";
  const isAppleMobile = /iPad|iPhone|iPod/.test(userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isStandalone = window.matchMedia?.("(display-mode: standalone)").matches
    || navigator.standalone === true;

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  if (isStandalone) {
    button.hidden = true;
    return;
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event;
    button.hidden = false;
  });

  button.addEventListener("click", async () => {
    status.hidden = false;
    if (!deferredPrompt) {
      status.textContent = isAppleMobile
        ? "Dans Safari, touche Partager puis « Ajouter à l’écran d’accueil »."
        : "Dans le menu du navigateur, choisis « Installer AoutfIA » ou « Ajouter à l’écran d’accueil ».";
      return;
    }

    const promptEvent = deferredPrompt;
    deferredPrompt = null;
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    status.textContent = choice?.outcome === "accepted"
      ? "AoutfIA va être installée sur cet appareil."
      : "Installation annulée. Tu peux réessayer depuis ce bouton.";
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    button.hidden = true;
    status.hidden = false;
    status.textContent = "AoutfIA est installée sur cet appareil.";
  });
})();
