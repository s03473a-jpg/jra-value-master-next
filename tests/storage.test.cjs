const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const acorn = require("acorn");
const { IDBFactory } = require("fake-indexeddb");

const html = fs.readFileSync("index.html", "utf8");
const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]);
const required = new Set(["writeAppStorage", "persistAndWait", "persistBatch"]);
const declarations = new Map();

for (const script of scripts) {
  let ast;
  try { ast = acorn.parse(script, { ecmaVersion: "latest", sourceType: "script" }); }
  catch { continue; }
  for (const node of ast.body) {
    if (node.type === "FunctionDeclaration" && required.has(node.id?.name)) {
      declarations.set(node.id.name, script.slice(node.start, node.end));
    }
  }
}
for (const name of required) {
  if (!declarations.has(name)) throw new Error("Could not locate production function: " + name);
}

async function makeHarness() {
  const factory = new IDBFactory();
  const request = factory.open("jra-storage-test-" + Math.random(), 1);
  request.onupgradeneeded = () => request.result.createObjectStore("appData", { keyPath: "key" });
  const db = await new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const alerts = [];
  const cache = new Map();
  const changed = new Set();
  const context = vm.createContext({
    appStorageCache: cache,
    appStorageChangedKeys: changed,
    appStorageReady: true,
    appStorageDb: db,
    appStorageWriteQueue: Promise.resolve(),
    localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
    alert(message) { alerts.push(message); },
    console: { error() {} },
    Promise, Map, Set, Error
  });
  vm.runInContext([...declarations.values()].join("\n"), context);
  return { db, context, cache, changed, alerts };
}

function read(db, key) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("appData", "readonly");
    const request = tx.objectStore("appData").get(key);
    request.onsuccess = () => resolve(request.result?.value);
    request.onerror = () => reject(request.error);
  });
}

function putInitial(db, key, value) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("appData", "readwrite");
    tx.objectStore("appData").put({ key, value });
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("initial write aborted"));
  });
}

function forceNextWriteAbort(db) {
  const original = db.transaction.bind(db);
  let armed = true;
  db.transaction = (...args) => {
    const tx = original(...args);
    if (armed && args[1] === "readwrite") {
      armed = false;
      Promise.resolve().then(() => { try { tx.abort(); } catch {} });
    }
    return tx;
  };
}

test("persistBatch commits all keys in one successful transaction", async () => {
  const h = await makeHarness();
  h.cache.set("horses", ["old"]);
  h.cache.set("races", ["old"]);
  const ok = await h.context.persistBatch([["horses", ["new"]], ["races", ["new"]]]);
  assert.equal(ok, true);
  assert.deepEqual(await read(h.db, "horses"), ["new"]);
  assert.deepEqual(await read(h.db, "races"), ["new"]);
  assert.deepEqual(h.cache.get("horses"), ["new"]);
  assert.deepEqual(h.cache.get("races"), ["new"]);
});

test("persistBatch abort leaves every stored key unchanged and rolls cache back", async () => {
  const h = await makeHarness();
  await putInitial(h.db, "horses", ["old-horse"]);
  await putInitial(h.db, "races", ["old-race"]);
  h.cache.set("horses", ["old-horse"]);
  h.cache.set("races", ["old-race"]);
  forceNextWriteAbort(h.db);
  const ok = await h.context.persistBatch([["horses", ["new-horse"]], ["races", ["new-race"]]]);
  assert.equal(ok, false);
  assert.deepEqual(await read(h.db, "horses"), ["old-horse"]);
  assert.deepEqual(await read(h.db, "races"), ["old-race"]);
  assert.deepEqual(h.cache.get("horses"), ["old-horse"]);
  assert.deepEqual(h.cache.get("races"), ["old-race"]);
  assert.equal(h.alerts.length, 1);
});

test("persistAndWait resolves only after the individual write commits", async () => {
  const h = await makeHarness();
  h.cache.set("horses", ["old"]);
  const ok = await h.context.persistAndWait("horses", ["saved"]);
  assert.equal(ok, true);
  assert.deepEqual(await read(h.db, "horses"), ["saved"]);
});

test("persistAndWait reports abort and restores the prior cache value", async () => {
  const h = await makeHarness();
  await putInitial(h.db, "horses", ["stored"]);
  h.cache.set("horses", ["stored"]);
  forceNextWriteAbort(h.db);
  const ok = await h.context.persistAndWait("horses", ["not-saved"]);
  assert.equal(ok, false);
  assert.deepEqual(await read(h.db, "horses"), ["stored"]);
  assert.deepEqual(h.cache.get("horses"), ["stored"]);
  assert.equal(h.alerts.length, 1);
});
