"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const ROOT = path.join(__dirname, "..");
const SOURCE = fs.readFileSync(path.join(ROOT, "pwa-install.js"), "utf8");

function loadPwa({ userAgent = "Android", standalone = false } = {}) {
  const button = {
    hidden: false,
    textContent: "Installer l’app",
    listeners: new Map(),
    addEventListener(name, callback) { this.listeners.set(name, callback); },
  };
  const status = { hidden: true, textContent: "" };
  const windowListeners = new Map();
  let registeredPath = null;
  const document = {
    getElementById(id) {
      return id === "install-app" ? button : id === "install-app-status" ? status : null;
    },
  };
  const navigator = {
    userAgent,
    standalone: false,
    platform: "",
    maxTouchPoints: 0,
    serviceWorker: {
      register: async (path) => { registeredPath = path; return {}; },
    },
  };
  const window = {
    matchMedia: () => ({ matches: standalone }),
    addEventListener(name, callback) { windowListeners.set(name, callback); },
  };
  vm.runInNewContext(SOURCE, { document, window, navigator }, { filename: "pwa-install.js" });
  return { button, status, windowListeners, registeredPath: () => registeredPath };
}

test("le manifeste fournit une installation autonome avec ses icônes locales", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.scope, "./");
  assert.ok(manifest.icons.some((icon) => icon.sizes === "192x192" && icon.type === "image/png"));
  assert.ok(manifest.icons.some((icon) => icon.sizes === "512x512" && icon.purpose.includes("maskable")));
  for (const icon of manifest.icons) {
    assert.ok(fs.existsSync(path.join(ROOT, icon.src.replace(/^\.\//, ""))));
  }
});

test("le bouton lance l’invite native et le service worker s’enregistre depuis l’accueil", async () => {
  const app = loadPwa();
  assert.equal(app.registeredPath(), "./sw.js");
  let prevented = false;
  let prompted = false;
  app.windowListeners.get("beforeinstallprompt")({
    preventDefault() { prevented = true; },
    async prompt() { prompted = true; },
    userChoice: Promise.resolve({ outcome: "accepted" }),
  });
  await app.button.listeners.get("click")();
  assert.equal(prevented, true);
  assert.equal(prompted, true);
  assert.match(app.status.textContent, /va être installée/);
});

test("le bouton donne les étapes d’ajout à l’écran d’accueil sur iPhone", async () => {
  const app = loadPwa({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1" });
  await app.button.listeners.get("click")();
  assert.match(app.status.textContent, /Safari/);
  assert.match(app.status.textContent, /Ajouter à l’écran d’accueil/);
});

test("le bouton est masqué quand AoutfIA est déjà installée en mode autonome", () => {
  const app = loadPwa({ standalone: true });
  assert.equal(app.button.hidden, true);
});
