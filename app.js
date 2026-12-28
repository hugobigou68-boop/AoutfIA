"use strict";

const CURRENT_USER_ID = window.aoutfiaCurrentUserId;
const wardrobeStorage = window.aoutfiaWardrobeStorage;
const MAX_WARDROBE_ITEMS = 30;
const ALLOWED_CATEGORIES = new Set(["haut", "bas", "manteau", "chaussures"]);
const ALLOWED_STYLES = new Set(["décontracté", "chic", "sport"]);
const ALLOWED_SEASONS = new Set(["été", "hiver", "mi-saison", "toutes"]);

function safeLocalText(value, maxLength = 100) {
  return typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, maxLength) : "";
}

function createId() {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === "function") return globalThis.crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function isSafeImageData(value) {
  return typeof value === "string" && /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/i.test(value);
}

function loadWardrobe() {
  try {
    const saved = wardrobeStorage.load(localStorage, CURRENT_USER_ID);
    if (!Array.isArray(saved)) return [];
    return saved
      .filter((item) => item && typeof item === "object" && !Array.isArray(item))
      .slice(0, MAX_WARDROBE_ITEMS)
      .map((item) => ({
        id: safeLocalText(item.id, 80) || createId(),
        image: isSafeImageData(item.image) ? item.image : "",
        name: safeLocalText(item.name, 80) || "Vêtement",
        category: ALLOWED_CATEGORIES.has(item.category) ? item.category : "haut",
        color: safeLocalText(item.color, 40) || "Couleur inconnue",
        style: ALLOWED_STYLES.has(item.style) ? item.style : "décontracté",
        season: ALLOWED_SEASONS.has(item.season) ? item.season : "toutes",
      }));
  } catch {
    return [];
  }
}

let wardrobe = loadWardrobe();
let currentWeather = "Météo inconnue";
let activeFilter = "tous";

// Retire la clé client qui pouvait être enregistrée par l’ancienne version.
try {
  localStorage.removeItem("outfia_api_key");
} catch {
  // Certains navigateurs peuvent bloquer le stockage local.
}

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

// Navigation
const navButtons = document.querySelectorAll(".nav-btn");
navButtons.forEach((button) => {
  button.addEventListener("click", () => {
    navButtons.forEach((item) => item.classList.remove("active"));
    document.querySelectorAll(".tab-content").forEach((tab) => tab.classList.remove("active"));
    button.classList.add("active");
    document.getElementById(button.dataset.target)?.classList.add("active");
  });
});

// Météo géolocalisée (Open-Meteo)
function weatherCodeToText(code) {
  if (code === 0) return { text: "Ciel dégagé", icon: "☀️" };
  if (code <= 3) return { text: "Nuageux", icon: "⛅" };
  if (code <= 48) return { text: "Brouillard", icon: "🌫️" };
  if (code <= 67) return { text: "Pluie", icon: "🌧️" };
  if (code <= 77) return { text: "Neige", icon: "❄️" };
  return { text: "Averses / Orage", icon: "⛈️" };
}

async function fetchWeather() {
  const tempEl = document.getElementById("weather-temp");
  const descEl = document.getElementById("weather-desc");
  const iconEl = document.getElementById("weather-icon");
  if (!navigator.geolocation) {
    descEl.textContent = "Géolocalisation non supportée.";
    return;
  }

  descEl.textContent = "Localisation en cours…";
  navigator.geolocation.getCurrentPosition(
    async (position) => {
      const { latitude, longitude } = position.coords;
      try {
        const url = new URL("https://api.open-meteo.com/v1/forecast");
        url.search = new URLSearchParams({
          latitude: String(latitude),
          longitude: String(longitude),
          current: "temperature_2m,precipitation,wind_speed_10m,weather_code",
          timezone: "auto",
        }).toString();
        const response = await fetch(url);
        if (!response.ok) throw new Error("Météo indisponible");
        const data = await response.json();
        const current = data.current;
        const info = weatherCodeToText(current.weather_code);
        tempEl.textContent = `${Math.round(current.temperature_2m)} °C`;
        iconEl.textContent = info.icon;
        descEl.textContent = `${info.text} • Vent ${Math.round(current.wind_speed_10m)} km/h`;
        currentWeather = `${Math.round(current.temperature_2m)}°C, ${info.text}, précipitations ${current.precipitation}mm, vent ${Math.round(current.wind_speed_10m)}km/h`;
      } catch {
        descEl.textContent = "Météo momentanément indisponible.";
      }
    },
    () => {
      descEl.textContent = "Autorise la localisation pour afficher la météo.";
    },
    { timeout: 10000, maximumAge: 10 * 60 * 1000 }
  );
}

document.getElementById("weather-desc").textContent = "La météo n’est pas chargée. Choisis l’action ci-dessus pour la demander.";
document.getElementById("btn-refresh-weather").addEventListener("click", fetchWeather);

// Garde-robe
const wardrobeGrid = document.getElementById("wardrobe-grid");
const uploadStatus = document.getElementById("upload-status");
const outfitResults = document.getElementById("outfit-results");

function saveWardrobe() {
  return wardrobeStorage.save(localStorage, CURRENT_USER_ID, wardrobe);
}

function renderWardrobe() {
  wardrobeGrid.replaceChildren();
  const filtered = activeFilter === "tous" ? wardrobe : wardrobe.filter((item) => item.category === activeFilter);
  if (filtered.length === 0) {
    const empty = document.createElement("p");
    empty.className = "muted empty-message";
    empty.textContent = "Aucun vêtement dans cette catégorie.";
    wardrobeGrid.append(empty);
    return;
  }

  filtered.forEach((item) => {
    const card = document.createElement("article");
    card.className = "item-card";

    if (item.image) {
      const image = document.createElement("img");
      image.src = item.image;
      image.alt = item.name;
      image.loading = "lazy";
      card.append(image);
    }

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "delete-btn";
    deleteButton.setAttribute("aria-label", `Supprimer ${item.name}`);
    deleteButton.textContent = "✕";
    deleteButton.addEventListener("click", () => deleteItem(item.id));
    card.append(deleteButton);

    const body = document.createElement("div");
    body.className = "item-body";
    const name = document.createElement("strong");
    name.textContent = item.name;
    const details = document.createElement("span");
    details.textContent = `${item.category} • ${item.color} • ${item.season}`;
    body.append(name, details);
    card.append(body);
    wardrobeGrid.append(card);
  });
}

function deleteItem(id) {
  const previous = wardrobe;
  wardrobe = wardrobe.filter((item) => item.id !== id);
  if (!saveWardrobe()) {
    wardrobe = previous;
    uploadStatus.textContent = "Impossible d’enregistrer la modification sur cet appareil.";
    return;
  }
  renderWardrobe();
}

document.querySelectorAll(".filter-btn").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".filter-btn").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    activeFilter = button.dataset.cat;
    renderWardrobe();
  });
});

renderWardrobe();

document.getElementById("btn-clear-wardrobe").addEventListener("click", () => {
  const confirmed = window.confirm("Effacer toute la garde-robe locale de ce compte sur cet appareil ? Cette action ne touche pas aux autres comptes, aux données distantes ni aux anciennes données locales non attribuées.");
  if (!confirmed) return;
  if (!wardrobeStorage.clear(localStorage, CURRENT_USER_ID)) {
    uploadStatus.textContent = "Impossible d’effacer la garde-robe locale de ce compte sur cet appareil.";
    return;
  }
  wardrobe = [];
  renderWardrobe();
  uploadStatus.textContent = "La garde-robe locale de ce compte a été effacée sur cet appareil.";
});

document.getElementById("btn-export-wardrobe").addEventListener("click", () => {
  try {
    const file = new Blob([wardrobeStorage.exportJson(wardrobe)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = `aoutfia-garderobe-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
    uploadStatus.textContent = "Export JSON de la garde-robe de ce compte téléchargé localement.";
  } catch {
    uploadStatus.textContent = "Impossible de créer le fichier d’export sur cet appareil.";
  }
});

// Analyse des vêtements via le backend ; le jeton Cloudflare reste côté serveur.
const photoInput = document.getElementById("photo-input");
document.getElementById("btn-add-photo").addEventListener("click", () => photoInput.click());

function loadImageFile(file) {
  if (typeof createImageBitmap === "function") return createImageBitmap(file);
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Cette image ne peut pas être lue."));
    };
    image.src = url;
  });
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Impossible de préparer la photo."));
    reader.readAsDataURL(blob);
  });
}

async function compressImage(file) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("Choisis une image JPEG, PNG ou WebP.");
  }
  if (file.size > 15 * 1024 * 1024) throw new Error("La photo originale dépasse 15 Mo.");

  const source = await loadImageFile(file);
  try {
    const width = source.width || source.naturalWidth;
    const height = source.height || source.naturalHeight;
    if (!width || !height) throw new Error("Dimensions de photo invalides.");
    const scale = Math.min(1, 1280 / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Impossible de préparer la photo.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.78));
    if (!blob) throw new Error("Impossible de compresser la photo.");
    return await blobToDataUrl(blob);
  } finally {
    if (typeof source.close === "function") source.close();
  }
}

async function postJson(url, payload) {
  const auth = await window.aoutfiaAuthReady;
  if (!auth?.configured) throw new Error(auth?.message || "Le service de connexion n’est pas configuré.");
  return auth.apiFetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

photoInput.addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  uploadStatus.textContent = "Préparation et analyse de la photo…";
  try {
    const image = await compressImage(file);
    const confirmed = window.confirm("Avant l’envoi : cette photo compressée sera transmise au backend AoutfIA hébergé sur Render, puis à Cloudflare Workers AI pour analyse. Évite les visages et les documents sensibles. Continuer ?");
    if (!confirmed) {
      uploadStatus.textContent = "Envoi annulé. La photo n’a pas été transmise.";
      return;
    }
    const result = await postJson("/api/analyze-garment", {
      mimeType: "image/jpeg",
      image: image.split(",", 2)[1],
    });
    if (wardrobe.length >= MAX_WARDROBE_ITEMS) throw new Error(`La garde-robe est limitée à ${MAX_WARDROBE_ITEMS} vêtements.`);
    const item = { id: createId(), image, ...result };
    wardrobe.unshift(item);
    if (!saveWardrobe()) {
      wardrobe.shift();
      throw new Error("Le stockage de cet appareil est plein. Supprime quelques vêtements puis réessaie.");
    }
    renderWardrobe();
    uploadStatus.textContent = `Ajouté : ${item.name} (${item.color})`;
  } catch (error) {
    uploadStatus.textContent = error.message || "L’analyse a échoué. Réessaie dans un instant.";
  } finally {
    photoInput.value = "";
  }
});

// Génération des tenues via le backend
function displayOutfits(outfits) {
  outfitResults.replaceChildren();
  outfits.forEach((outfit) => {
    const card = document.createElement("article");
    card.className = "outfit-card";
    const title = document.createElement("h3");
    title.textContent = outfit.title;
    card.append(title);

    const items = document.createElement("div");
    items.className = "outfit-items";
    outfit.items.forEach((itemName) => {
      const pill = document.createElement("span");
      pill.className = "pill";
      pill.textContent = itemName;
      items.append(pill);
    });
    card.append(items);

    const reason = document.createElement("p");
    reason.className = "muted outfit-reason";
    reason.textContent = outfit.reason;
    card.append(reason);
    outfitResults.append(card);
  });
}

document.getElementById("btn-generate").addEventListener("click", async () => {
  const context = document.getElementById("day-context").value.trim().slice(0, 300) || "Journée classique";
  if (wardrobe.length < 2) {
    outfitResults.textContent = "Ajoute au moins 2 vêtements à ta garde-robe avant de générer une tenue.";
    return;
  }

  outfitResults.textContent = "L’IA compose tes tenues selon la météo…";
  const cleanList = wardrobe.map(({ name, category, color, style, season }) => ({ name, category, color, style, season }));
  try {
    const result = await postJson("/api/generate-outfits", {
      context,
      weather: currentWeather,
      wardrobe: cleanList,
    });
    displayOutfits(result.outfits);
  } catch (error) {
    outfitResults.textContent = error.message || "La génération a échoué. Réessaie dans un instant.";
  }
});
