"use strict";

(() => {
  function getStorageKey(userId) {
    if (typeof userId !== "string" || !userId.trim()) {
      throw new TypeError("Un identifiant de compte est nécessaire pour accéder à cette garde-robe.");
    }
    return `outfia_wardrobe_${userId}`;
  }

  function load(storage, userId) {
    try {
      const value = storage.getItem(getStorageKey(userId));
      const parsed = JSON.parse(value || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function save(storage, userId, items) {
    try {
      storage.setItem(getStorageKey(userId), JSON.stringify(items));
      return true;
    } catch {
      return false;
    }
  }

  function clear(storage, userId) {
    try {
      storage.removeItem(getStorageKey(userId));
      return true;
    } catch {
      return false;
    }
  }

  function exportJson(items) {
    const exportedItems = (Array.isArray(items) ? items : []).filter((item) => item && typeof item === "object" && !Array.isArray(item)).map((item) => ({
      id: item.id,
      image: item.image,
      name: item.name,
      category: item.category,
      color: item.color,
      style: item.style,
      season: item.season,
    }));
    return JSON.stringify({ format: "aoutfia-wardrobe", version: 1, items: exportedItems }, null, 2);
  }

  const api = Object.freeze({ getStorageKey, load, save, clear, exportJson });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.aoutfiaWardrobeStorage = api;
})();
