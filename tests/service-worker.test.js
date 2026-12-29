"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const ROOT = path.join(__dirname, "..");
const BASE = "https://example.test/AoutfIA/";
const SOURCE = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");

function loadWorker({ online = true } = {}) {
  const listeners = new Map();
  const entries = new Map([
    [new URL("./", BASE).href, "cached-home"],
    [new URL("./index.html", BASE).href, "cached-index"],
    [new URL("./style.css?v=10", BASE).href, "cached-css"],
  ]);
  let networkRequests = 0;
  const cache = {
    async match(request, options = {}) {
      const url = new URL(typeof request === "string" ? request : request.url, BASE);
      if (!options.ignoreSearch) return entries.get(url.href);
      return [...entries].find(([key]) => {
        const cachedUrl = new URL(key);
        return cachedUrl.origin === url.origin && cachedUrl.pathname === url.pathname;
      })?.[1];
    },
  };
  const context = {
    URL,
    self: {
      location: new URL(BASE),
      addEventListener(name, callback) { listeners.set(name, callback); },
    },
    caches: { async open() { return cache; } },
    async fetch() {
      networkRequests++;
      if (!online) throw new Error("offline");
      return "network-response";
    },
  };
  vm.runInNewContext(`${SOURCE}\nthis.config = { CACHE_NAME, ASSETS };`, context);
  async function request(url, mode = "navigate", method = "GET") {
    let response;
    listeners.get("fetch")({
      request: { url: new URL(url, BASE).href, mode, method },
      respondWith(value) { response = value; },
    });
    return response === undefined ? undefined : await response;
  }
  return { config: context.config, request, networkRequests: () => networkRequests };
}

test("la feuille versionnée contourne l’ancien cache et figure dans le précache", () => {
  const worker = loadWorker();
  assert.equal(worker.config.CACHE_NAME, "outfia-v10-editorial");
  assert.ok(worker.config.ASSETS.includes("./style.css?v=10"));
  for (const page of ["index.html", "admin.html"]) {
    const html = fs.readFileSync(path.join(ROOT, page), "utf8");
    assert.match(html, /href="style\.css\?v=10"/);
  }
  const oldCssUrl = new URL("style.css", BASE).href;
  const newCssUrl = new URL("style.css?v=10", BASE).href;
  assert.notEqual(oldCssUrl, newCssUrl, "le cache historique correspond à l’URL complète");
});

test("les pages privilégient le réseau et les ressources utilisent le cache", async () => {
  const worker = loadWorker();
  assert.equal(await worker.request("index.html"), "network-response");
  assert.equal(worker.networkRequests(), 1);
  assert.equal(await worker.request("style.css?v=10", "no-cors"), "cached-css");
  assert.equal(worker.networkRequests(), 1);
  assert.equal(await worker.request("https://other.test/index.html"), undefined);
  assert.equal(await worker.request("/api/test"), undefined);
  assert.equal(await worker.request("index.html", "navigate", "POST"), undefined);
});

test("hors ligne, une page en cache reste disponible même avec des paramètres", async () => {
  const worker = loadWorker({ online: false });
  assert.equal(await worker.request("index.html?source=test"), "cached-index");
  assert.equal(worker.networkRequests(), 1);
});
