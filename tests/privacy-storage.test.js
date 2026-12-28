"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const storageApi = require("../wardrobe-storage.js");

function createStorage(seed = {}) {
  const values = new Map(Object.entries(seed));
  return {
    values,
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
  };
}

test("la lecture est limitée à la clé du compte courant et ignore les anciennes données non attribuées", () => {
  const current = [{ id: "current-item", name: "Veste" }];
  const other = [{ id: "other-item", name: "Pull" }];
  const storage = createStorage({
    [storageApi.getStorageKey("user-current")]: JSON.stringify(current),
    [storageApi.getStorageKey("user-other")]: JSON.stringify(other),
    outfia_wardrobe: JSON.stringify([{ id: "legacy-item", name: "Donnée historique" }]),
  });

  assert.deepEqual(storageApi.load(storage, "user-current"), current);
  assert.equal(storage.values.has("outfia_wardrobe"), true, "les anciennes données non attribuées restent intactes");
  assert.deepEqual(storageApi.load(storage, "user-new"), [], "aucune migration/import historique implicite");
});

test("l’effacement retire uniquement la garde-robe locale du compte indiqué", () => {
  const storage = createStorage({
    [storageApi.getStorageKey("user-current")]: "[]",
    [storageApi.getStorageKey("user-other")]: "[\"other\"]",
    outfia_wardrobe: "[\"legacy\"]",
  });

  assert.equal(storageApi.clear(storage, "user-current"), true);
  assert.equal(storage.values.has(storageApi.getStorageKey("user-current")), false);
  assert.equal(storage.values.get(storageApi.getStorageKey("user-other")), "[\"other\"]");
  assert.equal(storage.values.get("outfia_wardrobe"), "[\"legacy\"]");
  assert.equal(storageApi.clear(storage, ""), false, "un compte absent ne peut pas supprimer de clé");
});

test("l’export JSON ne contient que les vêtements fournis et leurs champs autorisés", () => {
  const storage = createStorage({
    [storageApi.getStorageKey("user-current")]: JSON.stringify([
      { id: "current-item", image: "data:image/jpeg;base64,AA==", name: "Veste", category: "haut", color: "bleu", style: "chic", season: "hiver", access_token: "must-not-export" },
    ]),
    [storageApi.getStorageKey("user-other")]: JSON.stringify([{ id: "other-item", name: "Manteau" }]),
    outfia_wardrobe: JSON.stringify([{ id: "legacy-item", name: "Donnée historique" }]),
  });
  const parsed = JSON.parse(storageApi.exportJson(storageApi.load(storage, "user-current")));

  assert.equal(parsed.format, "aoutfia-wardrobe");
  assert.equal(parsed.version, 1);
  assert.equal(parsed.items.length, 1);
  assert.equal(parsed.items[0].name, "Veste");
  assert.equal(Object.hasOwn(parsed.items[0], "access_token"), false);
  assert.equal(JSON.stringify(parsed).includes("must-not-export"), false);
  assert.equal(JSON.stringify(parsed).includes("other-item"), false);
  assert.equal(JSON.stringify(parsed).includes("legacy-item"), false);
});
