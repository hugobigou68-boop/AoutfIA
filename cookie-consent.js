"use strict";

(() => {
  const COOKIE_NAME = "outfia_info_banner_closed";
  const SIX_MONTHS_SECONDS = 60 * 60 * 24 * 180;

  function isDismissed(cookieString) {
    return String(cookieString || "").split(";").some((part) => part.trim() === `${COOKIE_NAME}=1`);
  }

  function dismissalCookie(isHttps) {
    return `${COOKIE_NAME}=1; Max-Age=${SIX_MONTHS_SECONDS}; Path=/; SameSite=Lax${isHttps ? "; Secure" : ""}`;
  }

  function writeDismissal(documentObject, isHttps) {
    documentObject.cookie = dismissalCookie(isHttps);
  }

  function addText(documentObject, parent, tag, className, text) {
    const node = documentObject.createElement(tag);
    if (className) node.className = className;
    node.textContent = text;
    parent.append(node);
    return node;
  }

  function initialize(documentObject, windowObject) {
    if (!documentObject?.body || documentObject.getElementById("preferences-cookies")) return;

    const banner = documentObject.createElement("section");
    banner.id = "preferences-cookies";
    banner.className = "cookie-info-banner";
    banner.setAttribute("role", "region");
    banner.setAttribute("aria-labelledby", "cookie-info-title");
    banner.hidden = isDismissed(documentObject.cookie);

    addText(documentObject, banner, "h2", "cookie-info-title", "Cookies et stockage du navigateur").id = "cookie-info-title";
    addText(documentObject, banner, "p", "", "AoutfIA utilise le stockage du navigateur pour la session et la garde-robe locale, ainsi qu’un cookie qui mémorise la fermeture de cette information. Aucun outil d’analytique ou de publicité n’a été repéré dans le code local examiné ; l’inventaire de la version publiée doit être vérifié avant publication.");
    addText(documentObject, banner, "p", "", "« Compris » ferme cette information pendant six mois sur cet appareil. Ce bouton n’enregistre pas un consentement à des traceurs facultatifs.");

    const details = documentObject.createElement("details");
    const summary = documentObject.createElement("summary");
    summary.textContent = "Stockages utilisés et durées observées";
    details.append(summary);
    const list = documentObject.createElement("ul");
    const storageDescriptions = [
      `Cookie première partie ${COOKIE_NAME} : fermeture de cette information ; 180 jours. Max-Age=15552000, Path=/, SameSite=Lax et Secure sur HTTPS. Aucun attribut Domain n’est défini ; il est lisible par le script du site.`,
      "Stockage local Supabase (clé d’authentification définie par le SDK) : session de connexion renouvelée automatiquement ; aucune durée fixe n’est configurée par AoutfIA. Elle reste jusqu’à déconnexion, révocation/expiration selon Supabase ou effacement des données du site.",
      "Stockage local outfia_wardrobe_<identifiant-du-compte> : photos et descriptions de la garde-robe du compte courant ; sans expiration définie par l’application, jusqu’à effacement dans AoutfIA ou suppression des données du site dans le navigateur.",
      "Ancienne clé locale outfia_wardrobe, si elle existe : ancienne garde-robe sans propriétaire identifié ; la version actuelle ne la lit, ne l’importe et ne l’efface pas. Elle reste jusqu’à suppression manuelle des données du site dans le navigateur.",
      "Ancienne clé locale outfia_api_key, si elle existe : retirée lorsque le module de l’application est chargé après l’ouverture de l’espace ; sinon elle peut rester jusqu’à ce chargement ou à l’effacement des données du site.",
      "Cache Storage du service worker (outfia-v6-privacy-ui) : fichiers de l’application uniquement ; conservés jusqu’à remplacement par une nouvelle version du service worker, suppression du cache par le navigateur ou effacement des données du site. Aucune durée calendaire n’est configurée.",
      "Réglage de permission de géolocalisation : géré par le navigateur, pas par un cookie AoutfIA ; sa durée dépend des réglages du navigateur et peut être révoquée dans ses paramètres.",
    ];
    for (const description of storageDescriptions) addText(documentObject, list, "li", "", description);
    details.append(list);
    banner.append(details);

    const actions = documentObject.createElement("div");
    actions.className = "cookie-info-actions";
    const closeButton = documentObject.createElement("button");
    closeButton.type = "button";
    closeButton.className = "btn-primary cookie-info-close";
    closeButton.textContent = "Compris";
    closeButton.addEventListener("click", () => {
      writeDismissal(documentObject, windowObject.location.protocol === "https:");
      banner.hidden = true;
    });
    actions.append(closeButton);

    const moreLink = documentObject.createElement("a");
    moreLink.href = "cookies.html";
    moreLink.className = "cookie-info-link";
    moreLink.textContent = "En savoir plus sur les cookies";
    actions.append(moreLink);
    banner.append(actions);
    documentObject.body.append(banner);

    if (windowObject.location.hash === `#${banner.id}`) {
      banner.hidden = false;
      banner.scrollIntoView({ behavior: "auto", block: "center" });
    }

    documentObject.querySelectorAll(".legal-links").forEach((footer) => {
      const reopen = documentObject.createElement("button");
      reopen.type = "button";
      reopen.className = "cookie-info-reopen";
      reopen.textContent = "Réouvrir les informations cookies";
      reopen.addEventListener("click", () => {
        banner.hidden = false;
        banner.scrollIntoView({ behavior: "smooth", block: "nearest" });
        closeButton.focus();
      });
      footer.append(reopen);
    });
  }

  const api = Object.freeze({ COOKIE_NAME, SIX_MONTHS_SECONDS, isDismissed, dismissalCookie, writeDismissal, initialize });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined" && typeof document !== "undefined") initialize(document, window);
})();
