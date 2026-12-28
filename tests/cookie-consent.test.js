"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const consent = require("../cookie-consent.js");

function makeElement(tagName) {
  return {
    tagName,
    children: [],
    listeners: {},
    attributes: {},
    hidden: false,
    append(...nodes) { this.children.push(...nodes); },
    setAttribute(name, value) { this.attributes[name] = value; },
    addEventListener(name, callback) { this.listeners[name] = callback; },
    scrollIntoView() {},
    focus() {},
  };
}

function makeDocument() {
  const all = [];
  const bannerHost = makeElement("footer");
  const body = makeElement("body");
  body.append = (...nodes) => {
    body.children.push(...nodes);
    for (const node of nodes) all.push(node);
  };
  return {
    body,
    cookie: "",
    createElement(tagName) {
      const element = makeElement(tagName);
      all.push(element);
      return element;
    },
    getElementById(id) { return all.find((element) => element.id === id) || null; },
    querySelectorAll(selector) { return selector === ".legal-links" ? [bannerHost] : []; },
    all,
    bannerHost,
  };
}

function findByText(root, text) {
  const matches = text instanceof RegExp ? text.test(root.textContent || "") : root.textContent === text;
  if (matches) return root;
  for (const child of root.children || []) {
    const found = findByText(child, text);
    if (found) return found;
  }
  return null;
}

test("le choix Compris est un cookie première partie six mois, Lax, Path=/ et Secure en HTTPS", () => {
  const cookie = consent.dismissalCookie(true);
  assert.equal(consent.SIX_MONTHS_SECONDS, 15552000);
  assert.match(cookie, /^outfia_info_banner_closed=1;/);
  assert.match(cookie, /Max-Age=15552000/);
  assert.match(cookie, /Path=\//);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, /Secure/);
  assert.doesNotMatch(cookie, /Domain=|HttpOnly/);
  assert.doesNotMatch(consent.dismissalCookie(false), /Secure/);
  assert.equal(consent.isDismissed("other=1; outfia_info_banner_closed=1; x=2"), true);
  assert.equal(consent.isDismissed("outfia_info_banner_closed=0"), false);
});

test("fermer le bandeau le masque six mois et le pied de page permet de le rouvrir", () => {
  const documentObject = makeDocument();
  const windowObject = { location: { protocol: "https:", hash: "" } };
  consent.initialize(documentObject, windowObject);

  const banner = documentObject.getElementById("preferences-cookies");
  assert.ok(banner);
  assert.equal(banner.hidden, false);
  const closeButton = findByText(banner, "Compris");
  assert.ok(closeButton);
  const moreLink = findByText(banner, "En savoir plus sur les cookies");
  assert.equal(moreLink.href, "cookies.html");
  assert.ok(findByText(banner, /Aucun outil d’analytique ou de publicité n’a été repéré dans le code local examiné/));
  closeButton.listeners.click();
  assert.equal(banner.hidden, true);
  assert.match(documentObject.cookie, /Max-Age=15552000; Path=\/; SameSite=Lax; Secure/);

  const reopenButton = findByText(documentObject.bannerHost, "Réouvrir les informations cookies");
  assert.ok(reopenButton);
  reopenButton.listeners.click();
  assert.equal(banner.hidden, false);
});

test("l’ancre preferences-cookies rouvre le bandeau même après sa fermeture", () => {
  const documentObject = makeDocument();
  documentObject.cookie = "outfia_info_banner_closed=1";
  const windowObject = { location: { protocol: "https:", hash: "#preferences-cookies" } };
  consent.initialize(documentObject, windowObject);

  const banner = documentObject.getElementById("preferences-cookies");
  assert.ok(banner);
  assert.equal(banner.hidden, false);
});

test("le script expose uniquement une information et ne charge aucun traceur optionnel", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "cookie-consent.js"), "utf8");
  assert.match(source, /Aucun outil d’analytique ou de publicité n’a été repéré dans le code local examiné/);
  assert.match(source, /banner\.id = "preferences-cookies"/);
  assert.match(source, /n’enregistre pas un consentement à des traceurs facultatifs/);
  assert.match(source, /Réouvrir les informations cookies/);
  assert.doesNotMatch(source, /\bfetch\s*\(|\bXMLHttpRequest\b|createElement\(["']script["']\)/);
});
