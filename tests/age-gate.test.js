"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const AUTH_SOURCE = fs.readFileSync(path.join(__dirname, "..", "auth.js"), "utf8");

function makeElement(id = "") {
  return {
    id,
    hidden: false,
    disabled: false,
    checked: false,
    textContent: "",
    value: "",
    dataset: {},
    listeners: new Map(),
    addEventListener(name, callback) { this.listeners.set(name, callback); },
    focus() {},
    querySelectorAll() { return []; },
    reset() {},
  };
}

async function loadAuth({ session = null, profileStatus = "approved" } = {}) {
  const ids = [
    "auth-gate", "auth-form", "auth-title", "auth-submit", "auth-switch", "age-confirmation",
    "auth-status", "account-state", "app-shell", "bottom-nav", "account-tools", "user-email",
    "admin-link", "sign-out", "check-access", "account-status-message", "auth-email", "auth-password",
  ];
  const elements = Object.fromEntries(ids.map((id) => [id, makeElement(id)]));
  elements["auth-email"].value = "adult@example.test";
  elements["auth-password"].value = "example-password-123";

  const signUpCalls = [];
  let signInCalls = 0;
  let profileCalls = 0;
  const auth = {
    configured: true,
    apiFetch: async () => {
      profileCalls += 1;
      return { status: profileStatus, user: { id: "approved-user", email: "adult@example.test" } };
    },
    client: {
      auth: {
        getSession: async () => ({ data: { session }, error: null }),
        onAuthStateChange() {},
        signUp: async (payload) => {
          signUpCalls.push(JSON.parse(JSON.stringify(payload)));
          return { data: { session: null }, error: null };
        },
        signInWithPassword: async () => {
          signInCalls += 1;
          return { error: null };
        },
        signOut: async () => ({ error: null }),
      },
    },
  };
  const document = { getElementById: (id) => elements[id] || null };
  const window = { aoutfiaAuthReady: Promise.resolve(auth) };
  const location = { origin: "https://aoutfia.example.test", pathname: "/index.html", reload() {} };

  vm.runInNewContext(AUTH_SOURCE, { document, window, location }, { filename: "auth.js" });
  await new Promise((resolve) => setImmediate(resolve));
  return { elements, signUpCalls, signInCalls: () => signInCalls, profileCalls: () => profileCalls };
}

test("la création de compte est bloquée sans déclaration 15+ et démarre après confirmation", async () => {
  const app = await loadAuth();
  const submit = app.elements["auth-form"].listeners.get("submit");
  assert.ok(submit);

  await submit({ preventDefault() {} });
  assert.equal(app.signUpCalls.length, 0);
  assert.match(app.elements["auth-status"].textContent, /Confirme que tu as 15 ans ou plus/);

  app.elements["age-confirmation"].checked = true;
  await submit({ preventDefault() {} });
  assert.equal(app.signUpCalls.length, 1);
  assert.deepEqual(Object.keys(app.signUpCalls[0]).sort(), ["email", "options", "password"]);
  assert.deepEqual(Object.keys(app.signUpCalls[0].options), ["emailRedirectTo"]);
});

test("la connexion est bloquée sans déclaration 15+ et démarre après confirmation", async () => {
  const app = await loadAuth();
  app.elements["auth-switch"].listeners.get("click")();
  const submit = app.elements["auth-form"].listeners.get("submit");

  await submit({ preventDefault() {} });
  assert.equal(app.signInCalls(), 0);
  assert.match(app.elements["auth-status"].textContent, /Confirme que tu as 15 ans ou plus/);

  app.elements["age-confirmation"].checked = true;
  await submit({ preventDefault() {} });
  assert.equal(app.signInCalls(), 1);
});

test("une session existante reste à la porte tant que la déclaration 15+ n’est pas cochée", async () => {
  const app = await loadAuth({ session: { user: { id: "existing-user", email: "adult@example.test" } } });
  assert.equal(app.elements["auth-gate"].hidden, false);
  assert.equal(app.elements["app-shell"].hidden, true);
  assert.match(app.elements["auth-status"].textContent, /réservé aux personnes âgées de 15 ans ou plus/);
  assert.equal(app.profileCalls(), 0);
});

test("une session existante ne vérifie le profil qu’après déclaration 15+", async () => {
  const app = await loadAuth({
    session: { user: { id: "existing-user", email: "adult@example.test" } },
    profileStatus: "pending",
  });
  app.elements["age-confirmation"].checked = true;
  app.elements["age-confirmation"].listeners.get("change")();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(app.profileCalls(), 1);
  assert.equal(app.elements["account-state"].hidden, false);
  assert.match(app.elements["account-status-message"].textContent, /attend la validation/);
});
