// End-to-end checks of the API against a throwaway local SQLite file.
// Never touches the real database: TURSO_DATABASE_URL is pointed at a temp
// file before the app is imported (dotenv does not override variables that
// are already set).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "compliment-diary-test-"));
process.env.TURSO_DATABASE_URL = `file:${path.join(tmpDir, "test.db")}`;
process.env.TURSO_AUTH_TOKEN = "";
process.env.GEMINI_API_KEY = "test-key-never-used";
process.env.NO_LISTEN = "1";
delete process.env.REQUIRE_DEVICE_KEY;

let server;
let base;

before(async () => {
  const { default: app } = await import("../index.js");
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server?.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

async function call(method, url, { key, body, raw } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (key) headers["X-Device-Key"] = key;
  const res = await fetch(base + url, { method, headers, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // not JSON
  }
  return { status: res.status, json, text };
}

const item = (text, fromPhoto = false) => ({ text, fromPhoto });
const KEY_A = "device-key-aaaa";
const KEY_B = "device-key-bbbb";
const DAY = "2026-08-01";
let a;
let b;

test("create two people", async () => {
  a = (await call("POST", "/api/persons", { body: { deviceKey: KEY_A, displayName: "가" } })).json;
  b = (await call("POST", "/api/persons", { body: { deviceKey: KEY_B, displayName: "나" } })).json;
  assert.ok(a.personId && b.personId && a.personId !== b.personId);
});

test("a new name over the limit is refused, an existing person is not re-checked", async () => {
  const long = "가".repeat(31);
  const refused = await call("POST", "/api/persons", { body: { deviceKey: "device-key-cccc", displayName: long } });
  assert.equal(refused.status, 400);
  const existing = await call("POST", "/api/persons", { body: { deviceKey: KEY_A, displayName: long } });
  assert.equal(existing.status, 200);
  assert.equal(existing.json.displayName, "가");
});

test("previous bundle (no key, all three items) still saves as a full replace", async () => {
  const res = await call("PUT", `/api/persons/${a.personId}/entries/${DAY}`, {
    body: { doneWell: item("하나"), endured: item("둘"), wordToMe: item("셋") },
  });
  assert.equal(res.status, 200);
  assert.equal(res.json.completed, true);
  assert.equal(res.json.totalDays, 1);
  assert.ok(res.json.entry.updatedAt);
});

test("sending one item leaves the other two as stored", async () => {
  const loaded = (await call("GET", `/api/persons/${a.personId}/entries/${DAY}`, { key: KEY_A })).json;
  const res = await call("PUT", `/api/persons/${a.personId}/entries/${DAY}`, {
    key: KEY_A,
    body: { endured: item("둘 고침"), base: loaded.updatedAt },
  });
  assert.equal(res.status, 200);
  assert.equal(res.json.entry.doneWell.text, "하나");
  assert.equal(res.json.entry.endured.text, "둘 고침");
  assert.equal(res.json.entry.wordToMe.text, "셋");
});

test("a screen that never loaded the entry (base null) cannot write over it", async () => {
  const res = await call("PUT", `/api/persons/${a.personId}/entries/${DAY}`, {
    key: KEY_A,
    body: { doneWell: item("덮어쓰기 시도"), base: null },
  });
  assert.equal(res.status, 409);
  assert.equal(res.json.entry.doneWell.text, "하나");
  const after = (await call("GET", `/api/persons/${a.personId}/entries/${DAY}`, { key: KEY_A })).json;
  assert.equal(after.doneWell.text, "하나");
  assert.equal(after.endured.text, "둘 고침");
});

test("a stale base is refused too", async () => {
  const res = await call("PUT", `/api/persons/${a.personId}/entries/${DAY}`, {
    key: KEY_A,
    body: { doneWell: item("x"), base: "2000-01-01 00:00:00" },
  });
  assert.equal(res.status, 409);
});

test("length limit applies to newly written text only", async () => {
  const loaded = (await call("GET", `/api/persons/${a.personId}/entries/${DAY}`, { key: KEY_A })).json;
  const tooLong = await call("PUT", `/api/persons/${a.personId}/entries/${DAY}`, {
    key: KEY_A,
    body: { doneWell: item("가".repeat(2001)), base: loaded.updatedAt },
  });
  assert.equal(tooLong.status, 400);
  const ok = await call("PUT", `/api/persons/${a.personId}/entries/${DAY}`, {
    key: KEY_A,
    body: { doneWell: item("가".repeat(2000)), base: loaded.updatedAt },
  });
  assert.equal(ok.status, 200);
});

test("bad shapes and future dates are refused, not crashed on", async () => {
  const url = `/api/persons/${a.personId}/entries`;
  assert.equal((await call("PUT", `${url}/${DAY}`, { key: KEY_A, body: { doneWell: { text: { a: 1 } } } })).status, 400);
  assert.equal((await call("PUT", `${url}/${DAY}`, { key: KEY_A, body: { doneWell: "글" } })).status, 400);
  assert.equal((await call("PUT", `${url}/2999-01-01`, { key: KEY_A, body: { doneWell: item("미래") } })).status, 400);
  assert.equal((await call("PUT", `${url}/${DAY}`, { key: KEY_A, raw: "{not json" })).status, 400);
  assert.equal((await call("GET", `/api/persons/abc/stats`)).status, 404);
  const unknown = await call("GET", "/api/nope");
  assert.equal(unknown.status, 404);
  assert.ok(unknown.json?.error);
});

test("clearing every item removes the day, with its hearts", async () => {
  const day = "2026-08-02";
  const url = `/api/persons/${a.personId}/entries/${day}`;
  const saved = await call("PUT", url, { key: KEY_A, body: { doneWell: item("지울 글"), base: null } });
  assert.equal(saved.status, 200);
  const cleared = await call("PUT", url, { key: KEY_A, body: { doneWell: item(""), base: saved.json.entry.updatedAt } });
  assert.equal(cleared.status, 200);
  assert.equal(cleared.json.entry, null);
  assert.equal((await call("GET", url, { key: KEY_A })).json, null);
});

test("recovery code is only shown to the owning device, even in phase 1", async () => {
  const url = `/api/persons/${a.personId}/recovery-code`;
  assert.equal((await call("GET", url)).status, 401);
  assert.equal((await call("GET", url, { key: KEY_B })).status, 403);
  const own = await call("GET", url, { key: KEY_A });
  assert.equal(own.status, 200);
  assert.match(own.json.recoveryCode, /^[A-Z0-9]{12}$/);

  const recovered = await call("POST", "/api/recover", { body: { recoveryCode: own.json.recoveryCode.toLowerCase() } });
  assert.equal(recovered.status, 200);
  assert.equal(recovered.json.deviceKey, KEY_A);
});

let groupCode;
let entryId;

test("groups: lower-case invite code works, feed and hearts work", async () => {
  const created = await call("POST", "/api/groups", { body: { deviceKey: KEY_A, displayName: "가", groupName: "모임" } });
  assert.equal(created.status, 200);
  groupCode = created.json.groupCode;
  const joined = await call("POST", `/api/groups/${groupCode.toLowerCase()}/join`, { body: { deviceKey: KEY_B, displayName: "나" } });
  assert.equal(joined.status, 200);

  const members = await call("GET", `/api/groups/${groupCode}/members`, { key: KEY_B });
  assert.equal(members.json.length, 2);

  // Entry for the 2026-08-01 feed is complete only if all three are filled.
  const loaded = (await call("GET", `/api/persons/${a.personId}/entries/${DAY}`, { key: KEY_A })).json;
  assert.ok(loaded.doneWell.text && loaded.endured.text && loaded.wordToMe.text);
  const feed = await call("GET", `/api/groups/${groupCode}/feed?date=${DAY}`, { key: KEY_B });
  assert.equal(feed.status, 200);
  entryId = feed.json[0].entryId;
  const hearted = await call("POST", `/api/groups/${groupCode}/entries/${entryId}/react`, { key: KEY_B, body: { personId: b.personId } });
  assert.deepEqual(hearted.json, { reactionCount: 1, reacted: true });
  // The viewer comes from the device key, not from a viewerId in the URL.
  const again = await call("GET", `/api/groups/${groupCode}/feed?date=${DAY}&viewerId=${a.personId}`, { key: KEY_B });
  assert.equal(again.json[0].viewerReacted, true);
});

test("phase 1: requests without a key are still served (logged only)", async () => {
  assert.equal((await call("GET", `/api/persons/${a.personId}/entries/${DAY}`)).status, 200);
  assert.equal((await call("GET", `/api/persons/${a.personId}/entries/${DAY}`, { key: KEY_B })).status, 200);
  assert.equal((await call("GET", `/api/groups/${groupCode}/feed?date=${DAY}`)).status, 200);
});

test("phase 2 (REQUIRE_DEVICE_KEY=1): only the owner and group members get in", async () => {
  process.env.REQUIRE_DEVICE_KEY = "1";
  try {
    const entryUrl = `/api/persons/${a.personId}/entries/${DAY}`;
    assert.equal((await call("GET", entryUrl)).status, 401);
    assert.equal((await call("GET", entryUrl, { key: KEY_B })).status, 403);
    assert.equal((await call("PUT", entryUrl, { key: KEY_B, body: { doneWell: item("남의 글") } })).status, 403);
    assert.equal((await call("GET", `/api/persons/${a.personId}/entries?month=2026-08`, { key: KEY_B })).status, 403);
    assert.equal((await call("GET", `/api/persons/${a.personId}/groups`, { key: KEY_B })).status, 403);
    assert.equal((await call("GET", entryUrl, { key: KEY_A })).status, 200);

    // Someone outside the group, and someone trying to act as another member.
    const outsider = "device-key-dddd";
    await call("POST", "/api/persons", { body: { deviceKey: outsider, displayName: "다" } });
    assert.equal((await call("GET", `/api/groups/${groupCode}/feed?date=${DAY}`, { key: outsider })).status, 403);
    assert.equal((await call("GET", `/api/groups/${groupCode}/members`)).status, 401);
    assert.equal((await call("POST", `/api/groups/${groupCode}/leave`, { key: KEY_B, body: { personId: a.personId } })).status, 403);
    assert.equal(
      (await call("POST", `/api/groups/${groupCode}/entries/${entryId}/react`, { key: KEY_B, body: { personId: a.personId } })).status,
      403
    );
    assert.equal((await call("GET", `/api/groups/${groupCode}/members`, { key: KEY_A })).status, 200);
    assert.equal((await call("POST", "/api/ocr", { body: { imageBase64: "x", mediaType: "image/png" } })).status, 401);
  } finally {
    delete process.env.REQUIRE_DEVICE_KEY;
  }
});

test("photo endpoint: bad input is refused before anything is sent out, and calls are capped", async () => {
  const bad = await call("POST", "/api/ocr", { key: KEY_A, body: { imageBase64: "x", mediaType: "text/plain" } });
  assert.equal(bad.status, 400);
  let last;
  for (let i = 0; i < 25; i++) {
    last = await call("POST", "/api/ocr", { key: KEY_A, body: { imageBase64: "x", mediaType: "text/plain" } });
  }
  assert.equal(last.status, 429);
});
