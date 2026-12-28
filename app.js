// --- ÉTAT DE L'APPLICATION ---
let wardrobe = JSON.parse(localStorage.getItem("outfia_wardrobe")) || [];
let apiKey = localStorage.getItem("outfia_api_key") || "";
let currentWeather = "Météo inconnue";
let activeFilter = "tous";

// --- ENREGISTREMENT DU SERVICE WORKER (PWA) ---
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

// --- NAVIGATION PAR ONGLETS ---
document.querySelectorAll(".nav-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".nav-btn").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".tab-content").forEach((t) => t.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(btn.dataset.target).classList.add("active");
  });
});

// --- MODALE CLÉ API ---
const modal = document.getElementById("settings-modal");
const apiKeyInput = document.getElementById("api-key-input");

document.getElementById("btn-settings").addEventListener("click", () => {
  apiKeyInput.value = apiKey;
  modal.classList.remove("hidden");
});

document.getElementById("btn-close-modal").addEventListener("click", () => {
  modal.classList.add("hidden");
});

document.getElementById("btn-save-key").addEventListener("click", () => {
  apiKey = apiKeyInput.value.trim();
  localStorage.setItem("outfia_api_key", apiKey);
  modal.classList.add("hidden");
  alert("Clé API enregistrée !");
});

// --- MÉTÉO GÉOLOCALISÉE (OPEN-METEO) ---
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

  descEl.textContent = "Localisation en cours...";

  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      const { latitude, longitude } = pos.coords;
      try {
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,precipitation,wind_speed_10m,weather_code&timezone=auto`;
        const res = await fetch(url);
        const data = await res.json();
        const cur = data.current;
        const info = weatherCodeToText(cur.weather_code);

        tempEl.textContent = `${Math.round(cur.temperature_2m)} °C`;
        iconEl.textContent = info.icon;
        descEl.textContent = `${info.text} • Vent ${Math.round(cur.wind_speed_10m)} km/h`;

        currentWeather = `${cur.temperature_2m}°C, ${info.text}, précipitations ${cur.precipitation}mm, vent ${cur.wind_speed_10m}km/h`;
      } catch {
        descEl.textContent = "Erreur lors de la récupération météo.";
      }
    },
    () => {
      descEl.textContent = "Autorise la localisation pour la météo.";
    }
  );
}

document.getElementById("btn-refresh-weather").addEventListener("click", fetchWeather);
fetchWeather();

// --- AFFICHAGE DE LA GARDE-ROBE ---
function renderWardrobe() {
  const grid = document.getElementById("wardrobe-grid");
  const filtered =
    activeFilter === "tous"
      ? wardrobe
      : wardrobe.filter((item) => item.category === activeFilter);

  if (filtered.length === 0) {
    grid.innerHTML = `<p class="muted" style="grid-column: span 2; text-align:center;">Aucun vêtement dans cette catégorie.</p>`;
    return;
  }

  grid.innerHTML = filtered
    .map(
      (item) => `
      <div class="item-card">
        <button class="delete-btn" onclick="deleteItem('${item.id}')">✕</button>
        <img src="${item.image}" alt="${item.name}" />
        <div class="item-body">
          <strong>${item.name}</strong>
          <span>${item.category} • ${item.color} • ${item.season}</span>
        </div>
      </div>
    `
    )
    .join("");
}

window.deleteItem = (id) => {
  wardrobe = wardrobe.filter((i) => i.id !== id);
  localStorage.setItem("outfia_wardrobe", JSON.stringify(wardrobe));
  renderWardrobe();
};

document.querySelectorAll(".filter-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".filter-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    activeFilter = btn.dataset.cat;
    renderWardrobe();
  });
});

renderWardrobe();

// --- AJOUT D'UNE PHOTO + ANALYSE IA (GEMINI) ---
const photoInput = document.getElementById("photo-input");
const statusMsg = document.getElementById("upload-status");

document.getElementById("btn-add-photo").addEventListener("click", () => {
  if (!apiKey) {
    alert("Configure d'abord ta clé API Gemini dans les paramètres (⚙️).");
    modal.classList.remove("hidden");
    return;
  }
  photoInput.click();
});

photoInput.addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;

  statusMsg.textContent = "Analyse de la photo par l'IA en cours...";

  const reader = new FileReader();
  reader.onload = async () => {
    const base64Full = reader.result;
    const base64Data = base64Full.split(",")[1];
    const mimeType = file.type || "image/jpeg";

    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;
      const prompt = `Analyse ce vêtement sur la photo et réponds UNIQUEMENT en JSON valide (sans texte autour, sans balises markdown) avec ce format :
{"name":"Nom court du vêtement","category":"haut|bas|manteau|chaussures","color":"couleur principale","style":"décontracté|chic|sport","season":"été|hiver|mi-saison|toutes"}`;

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                { inline_data: { mime_type: mimeType, data: base64Data } },
              ],
            },
          ],
        }),
      });

      const data = await res.json();
      const rawText = data.candidates[0].content.parts[0].text
        .replace(/```json|```/g, "")
        .trim();
      const parsed = JSON.parse(rawText);

      wardrobe.unshift({
        id: Date.now().toString(),
        image: base64Full,
        ...parsed,
      });

      localStorage.setItem("outfia_wardrobe", JSON.stringify(wardrobe));
      renderWardrobe();
      statusMsg.textContent = `Ajouté : ${parsed.name} (${parsed.color})`;
    } catch (err) {
      console.error(err);
      statusMsg.textContent = "Erreur lors de l'analyse IA. Vérifie ta clé API.";
    }
  };
  reader.readAsDataURL(file);
});

// --- GÉNÉRATION DE TENUES AVEC L'IA ---
document.getElementById("btn-generate").addEventListener("click", async () => {
  const resultsEl = document.getElementById("outfit-results");
  const context = document.getElementById("day-context").value.trim() || "Journée classique";

  if (!apiKey) {
    alert("Configure d'abord ta clé API Gemini dans les paramètres (⚙️).");
    modal.classList.remove("hidden");
    return;
  }

  if (wardrobe.length < 2) {
    alert("Ajoute au moins 2 vêtements dans ta garde-robe avant de générer une tenue !");
    return;
  }

  resultsEl.innerHTML = `<p class="status-msg">L'IA compose tes tenues selon la météo...</p>`;

  const cleanList = wardrobe.map(({ id, name, category, color, style, season }) => ({
    id,
    name,
    category,
    color,
    style,
    season,
  }));

  const prompt = `Tu es OutfIA, un styliste personnel.
Météo actuelle : ${currentWeather}
Contexte de la journée : ${context}
Garde-robe disponible (JSON) : ${JSON.stringify(cleanList)}

Propose exactement 2 tenues adaptées à la météo et au contexte.
Réponds UNIQUEMENT en JSON valide (sans markdown) avec ce format :
[{"title":"Nom du look","items":["nom exact du vêtement 1","nom exact du vêtement 2"],"reason":"Explication courte liée à la météo et au contexte"}]`;

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
      }),
    });

    const data = await res.json();
    const rawText = data.candidates[0].content.parts[0].text
      .replace(/```json|```/g, "")
      .trim();
    const outfits = JSON.parse(rawText);

    resultsEl.innerHTML = outfits
      .map(
        (o) => `
        <div class="outfit-card">
          <h3>${o.title}</h3>
          <div class="outfit-items">
            ${o.items.map((i) => `<span class="pill">${i}</span>`).join("")}
          </div>
          <p class="muted" style="margin:0;">${o.reason}</p>
        </div>
      `
      )
      .join("");
  } catch (err) {
    console.error(err);
    resultsEl.innerHTML = `<p class="status-msg" style="color:red;">Erreur lors de la génération. Vérifie ta clé API.</p>`;
  }
});