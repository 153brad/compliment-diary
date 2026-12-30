import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { GoogleGenerativeAI } from "@google/generative-ai";
import {
  getPersonById,
  getPersonByRecoveryCode,
  getPersonByDeviceKey,
  ensurePerson,
  getGroupByCode,
  createGroup,
  createMembership,
  deleteMembership,
  isPersonInGroup,
  listGroupsForPerson,
  listPersonsInGroup,
  getEntry,
  getEntryById,
  upsertEntry,
  countEntryDaysForPerson,
  listEntriesForMonth,
  listEntriesForDateInGroup,
  toggleReaction,
  countReactions,
  hasReacted,
} from "./db.js";
import { statusForRow } from "./lib/entryStatus.js";
import { colorForIndex, initialOf } from "./lib/colors.js";
import { isValidDate, isValidMonth, kstDateISO, formatKstTime } from "./lib/date.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// "gemini-2.5-flash" is no longer available to new API keys — use the rolling
// lightweight-flash alias instead so this keeps working as Google rotates models.
const GEMINI_MODEL = "gemini-flash-latest";
const ITEM_LABELS = { doneWell: "하나", endured: "둘", wordToMe: "셋" };
// [request key, column prefix in `entries`, field prefix for upsertEntry]
const ENTRY_ITEMS = [
  ["doneWell", "done_well", "doneWell"],
  ["endured", "endured", "endured"],
  ["wordToMe", "word_to_me", "wordToMe"],
];

// Limits apply to text being newly written; anything already stored is left
// as it is (see the PUT entries handler).
const MAX_ITEM_CHARS = 2000;
const MAX_NAME_CHARS = 30;
const MAX_GROUP_NAME_CHARS = 40;

// Phase 1 (default): requests without a matching X-Device-Key are logged but
// still served, so a phone still running the previous bundle keeps working.
// Phase 2: set REQUIRE_DEVICE_KEY=1 on the host once the logs are quiet.
// Read per request so the tests can exercise both phases.
const requireDeviceKey = () => process.env.REQUIRE_DEVICE_KEY === "1";

const app = express();
// The client is served from this same origin (and through Vite's proxy in
// dev), so no cross-origin access is offered.
// Only the photo endpoint needs a large body; everything else is short text.
app.use("/api/ocr", express.json({ limit: "15mb" }));
app.use(express.json({ limit: "200kb" }));

/** Express 4 doesn't catch a rejected promise from an async handler — the
 * request would hang and the process could exit. Route every handler through
 * this so a failed DB call becomes a normal 500 response instead. */
const route = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);

app.get("/api/health", (req, res) => res.json({ ok: true }));

// ---------------------------------------------------------------------------
// OCR
// ---------------------------------------------------------------------------

const OCR_PROMPT =
  "이 사진에는 손글씨로 적힌 칭찬 일기 문장이 있어. 사진 속 손글씨 문장을 정확히 읽어서 텍스트로만 답해줘. " +
  "따옴표, 설명, 사족 없이 읽은 문장 그대로만 반환해. 여러 줄이면 줄바꿈 없이 자연스럽게 이어서 반환해.";

const ALLOWED_MEDIA_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);

// In-memory and reset on restart — enough to stop the photo endpoint from
// being used to burn through the Gemini quota, without touching the database.
const OCR_PER_CALLER_PER_HOUR = 20;
const OCR_TOTAL_PER_DAY = 400;
const ocrCallerHits = new Map();
let ocrDay = { key: "", count: 0 };

function ocrLimitExceeded(callerKey) {
  const now = Date.now();
  const dayKey = kstDateISO(0);
  if (ocrDay.key !== dayKey) ocrDay = { key: dayKey, count: 0 };
  if (ocrDay.count >= OCR_TOTAL_PER_DAY) return true;

  const recent = (ocrCallerHits.get(callerKey) || []).filter((t) => now - t < 3600000);
  if (recent.length >= OCR_PER_CALLER_PER_HOUR) {
    ocrCallerHits.set(callerKey, recent);
    return true;
  }
  recent.push(now);
  ocrCallerHits.set(callerKey, recent);
  ocrDay.count += 1;
  if (ocrCallerHits.size > 5000) ocrCallerHits.clear();
  return false;
}

app.post("/api/ocr", route(async (req, res) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "서버 .env에 GEMINI_API_KEY를 설정해주세요." });
  }

  const caller = await personFromDeviceKey(req);
  if (!caller && requireDeviceKey()) {
    return res.status(401).json({ error: OLD_APP_MESSAGE });
  }
  const forwarded = (req.get("x-forwarded-for") || "").split(",")[0].trim();
  const callerKey = caller ? `person:${caller.id}` : `ip:${forwarded || req.socket.remoteAddress || "unknown"}`;
  if (ocrLimitExceeded(callerKey)) {
    return res.status(429).json({ error: "사진 인식을 너무 많이 사용했어요. 잠시 후 다시 시도해주세요." });
  }

  const { imageBase64, mediaType } = req.body || {};
  if (!imageBase64 || typeof imageBase64 !== "string") {
    return res.status(400).json({ error: "imageBase64가 필요해요." });
  }
  if (!ALLOWED_MEDIA_TYPES.has(mediaType)) {
    return res.status(400).json({ error: "지원하지 않는 이미지 형식이에요." });
  }

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: GEMINI_MODEL });
    const result = await model.generateContent([
      { inlineData: { data: imageBase64, mimeType: mediaType } },
      { text: OCR_PROMPT },
    ]);

    const text = (result.response.text() || "").trim();
    if (!text) {
      return res.status(422).json({ error: "사진에서 글자를 읽지 못했어요. 다시 시도해주세요." });
    }
    res.json({ text });
  } catch (err) {
    console.error("[ocr] gemini call failed:", err);
    res.status(502).json({ error: "사진을 인식하는 중 문제가 생겼어요. 다시 시도해주세요." });
  }
}));

// ---------------------------------------------------------------------------
// Persons / groups / memberships / entries / reactions
// ---------------------------------------------------------------------------

function personPublic(person) {
  const { avatarBg, avatarColor } = colorForIndex(person.color_index);
  return { id: person.id, name: person.display_name, initial: initialOf(person.display_name), avatarBg, avatarColor };
}

function rowToEntryPayload(row) {
  if (!row) return null;
  return {
    // Sent back by the client as `base` when saving, so the server can tell
    // whether the entry changed since that client last loaded it.
    updatedAt: row.updated_at,
    doneWell: { text: row.done_well_text, fromPhoto: !!row.done_well_from_photo },
    endured: { text: row.endured_text, fromPhoto: !!row.endured_from_photo },
    wordToMe: { text: row.word_to_me_text, fromPhoto: !!row.word_to_me_from_photo },
  };
}

function formatDayLabel(entryDate) {
  if (entryDate === kstDateISO(0)) return "오늘";
  if (entryDate === kstDateISO(-1)) return "어제";
  const [, m, d] = entryDate.split("-");
  return `${Number(m)}월 ${Number(d)}일`;
}

function formatTimeLabel(entryDate, updatedAtUtc) {
  return `${formatDayLabel(entryDate)} ${formatKstTime(updatedAtUtc)}`;
}

function ringProgressForRow(row) {
  if (!row) return 0;
  const filled = [row.done_well_text, row.endured_text, row.word_to_me_text].filter(Boolean).length;
  return filled / 3;
}

async function requireGroup(req, res) {
  // Invite codes are always generated in upper case; accept "hug482" too.
  const group = await getGroupByCode(String(req.params.code || "").trim().toUpperCase());
  if (!group) {
    res.status(404).json({ error: "그룹 코드를 찾을 수 없어요." });
    return null;
  }
  return group;
}

/** Loads the person a request is about and checks the request comes from
 * that person's own device (see authorizePerson). */
async function requirePerson(req, res, personId, options) {
  const id = Number(personId);
  const person = Number.isInteger(id) && id > 0 ? await getPersonById(id) : null;
  if (!person) {
    res.status(404).json({ error: "사용자를 찾을 수 없어요." });
    return null;
  }
  if (!authorizePerson(req, res, person, options)) return null;
  return person;
}

function validDeviceKey(deviceKey) {
  return typeof deviceKey === "string" && deviceKey.length > 0 && deviceKey.length <= 100;
}

const OLD_APP_MESSAGE = "앱이 예전 버전이에요. 앱을 완전히 닫았다가 다시 열어주세요.";

function deviceKeyOf(req) {
  const key = req.get("x-device-key");
  return validDeviceKey(key) ? key : null;
}

async function personFromDeviceKey(req) {
  const key = deviceKeyOf(req);
  return key ? (await getPersonByDeviceKey(key)) || null : null;
}

/** Is this request coming from the device that owns `person`?
 * `strict` routes refuse right away; the rest only refuse once
 * REQUIRE_DEVICE_KEY is on, and until then just log what they would refuse. */
function authorizePerson(req, res, person, { strict = false } = {}) {
  const key = deviceKeyOf(req);
  if (key && key === person.device_key) return true;

  const what = `${req.method} ${req.route?.path || req.path}`;
  if (strict || requireDeviceKey()) {
    console.warn(`[auth] refused (${key ? "wrong key" : "no key"}): ${what} person=${person.id}`);
    if (key) res.status(403).json({ error: "이 기기에서는 볼 수 없는 기록이에요." });
    else res.status(401).json({ error: OLD_APP_MESSAGE });
    return false;
  }
  console.warn(`[auth] would refuse (${key ? "wrong key" : "no key"}): ${what} person=${person.id}`);
  return true;
}

/** Group pages (members, feed) are for people in that group. */
async function authorizeGroupMember(req, res, group) {
  const viewer = await personFromDeviceKey(req);
  if (viewer && (await isPersonInGroup(viewer.id, group.id))) return true;

  const what = `${req.method} ${req.route?.path || req.path}`;
  if (requireDeviceKey()) {
    console.warn(`[auth] refused (not a member): ${what} group=${group.id}`);
    if (viewer) res.status(403).json({ error: "이 그룹의 멤버만 볼 수 있어요." });
    else res.status(401).json({ error: OLD_APP_MESSAGE });
    return false;
  }
  console.warn(`[auth] would refuse (not a member): ${what} group=${group.id}`);
  return true;
}

/** Name for a person about to be created. Someone who already exists keeps
 * the name they have, so the length limit never applies to them. */
async function checkNewPersonName(res, deviceKey, displayName) {
  if (await getPersonByDeviceKey(deviceKey)) return true;
  if (!displayName) {
    res.status(400).json({ error: "이름을 입력해주세요." });
    return false;
  }
  if (displayName.length > MAX_NAME_CHARS) {
    res.status(400).json({ error: `이름은 ${MAX_NAME_CHARS}자까지 쓸 수 있어요.` });
    return false;
  }
  return true;
}

function normalizeRecoveryCode(input) {
  return String(input || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

// --- person bootstrap (no group required) -----------------------------------

app.post("/api/persons", route(async (req, res) => {
  const deviceKey = req.body?.deviceKey;
  const displayName = String(req.body?.displayName || "").trim();
  if (!validDeviceKey(deviceKey)) return res.status(400).json({ error: "잘못된 요청이에요." });
  if (!(await checkNewPersonName(res, deviceKey, displayName))) return;

  const person = await ensurePerson(deviceKey, displayName);
  res.json({ personId: person.id, displayName: person.display_name });
}));

app.get("/api/persons/:personId/recovery-code", route(async (req, res) => {
  // Always checked, even before REQUIRE_DEVICE_KEY is on: this code hands
  // over the whole account, so it is only ever shown to the owning device.
  const person = await requirePerson(req, res, req.params.personId, { strict: true });
  if (!person) return;
  res.json({ recoveryCode: person.recovery_code });
}));

app.post("/api/recover", route(async (req, res) => {
  const recoveryCode = normalizeRecoveryCode(req.body?.recoveryCode);
  if (!recoveryCode) return res.status(400).json({ error: "복구 코드를 입력해주세요." });

  const person = await getPersonByRecoveryCode(recoveryCode);
  if (!person) return res.status(404).json({ error: "복구 코드를 찾을 수 없어요. 코드를 다시 확인해주세요." });

  res.json({ deviceKey: person.device_key, personId: person.id, displayName: person.display_name });
}));

// --- groups & membership ------------------------------------------------------

app.post("/api/groups", route(async (req, res) => {
  const deviceKey = req.body?.deviceKey;
  const displayName = String(req.body?.displayName || "").trim();
  const groupName = String(req.body?.groupName || "").trim();
  if (!validDeviceKey(deviceKey)) return res.status(400).json({ error: "잘못된 요청이에요." });
  if (!(await checkNewPersonName(res, deviceKey, displayName))) return;

  if (groupName.length > MAX_GROUP_NAME_CHARS) {
    return res.status(400).json({ error: `그룹 이름은 ${MAX_GROUP_NAME_CHARS}자까지 쓸 수 있어요.` });
  }

  const person = await ensurePerson(deviceKey, displayName);
  const group = await createGroup(groupName || "우리 다정한 친구들");
  await createMembership(person.id, group.id);
  res.json({
    groupCode: group.code,
    groupId: group.id,
    groupName: group.name,
    personId: person.id,
    displayName: person.display_name,
  });
}));

app.post("/api/groups/:code/join", route(async (req, res) => {
  const group = await requireGroup(req, res);
  if (!group) return;

  const deviceKey = req.body?.deviceKey;
  const displayName = String(req.body?.displayName || "").trim();
  if (!validDeviceKey(deviceKey)) return res.status(400).json({ error: "잘못된 요청이에요." });
  if (!(await checkNewPersonName(res, deviceKey, displayName))) return;

  const person = await ensurePerson(deviceKey, displayName);
  await createMembership(person.id, group.id);
  res.json({
    groupCode: group.code,
    groupId: group.id,
    groupName: group.name,
    personId: person.id,
    displayName: person.display_name,
  });
}));

app.post("/api/groups/:code/leave", route(async (req, res) => {
  const group = await requireGroup(req, res);
  if (!group) return;

  const person = await requirePerson(req, res, req.body?.personId);
  if (!person) return;

  await deleteMembership(person.id, group.id);
  res.json({ ok: true });
}));

app.get("/api/persons/:personId/groups", route(async (req, res) => {
  const person = await requirePerson(req, res, req.params.personId);
  if (!person) return;

  const rows = await listGroupsForPerson(person.id);
  res.json(rows.map((r) => ({ groupId: r.group_id, groupCode: r.group_code, groupName: r.group_name, joinedAt: r.joined_at })));
}));

app.get("/api/groups/:code/members", route(async (req, res) => {
  const group = await requireGroup(req, res);
  if (!group) return;
  if (!(await authorizeGroupMember(req, res, group))) return;

  // Korean calendar day, like the feed — the host's own clock is UTC, which
  // would keep showing yesterday's progress until 9am.
  const today = kstDateISO(0);
  const rawPersons = await listPersonsInGroup(group.id);
  const members = await Promise.all(
    rawPersons.map(async (p) => {
      const [todayRow, totalDays] = await Promise.all([getEntry(p.id, today), countEntryDaysForPerson(p.id)]);
      return {
        ...personPublic(p),
        totalDays,
        status: statusForRow(todayRow),
        ringProgress: ringProgressForRow(todayRow),
      };
    })
  );
  members.sort((a, b) => b.totalDays - a.totalDays);
  res.json(members);
}));

app.get("/api/groups/:code/feed", route(async (req, res) => {
  const group = await requireGroup(req, res);
  if (!group) return;
  if (!(await authorizeGroupMember(req, res, group))) return;

  const viewer = await personFromDeviceKey(req);
  const viewerId = viewer?.id ?? (Number(req.query.viewerId) || null);
  const date = req.query.date || kstDateISO(0);
  if (!isValidDate(date)) return res.status(400).json({ error: "date는 YYYY-MM-DD 형식이어야 해요." });
  if (date > kstDateISO(0)) return res.status(400).json({ error: "미래 날짜는 볼 수 없어요." });

  const isToday = date === kstDateISO(0);
  const rowsByPerson = new Map((await listEntriesForDateInGroup(group.id, date)).map((r) => [r.person_id, r]));

  const posts = [];
  for (const p of await listPersonsInGroup(group.id)) {
    const row = rowsByPerson.get(p.id);
    const status = statusForRow(row);
    if (status === "none") continue;

    const post = {
      memberId: p.id,
      ...personPublic(p),
      status,
      timeLabel: row ? formatTimeLabel(date, row.updated_at) : isToday ? "작성 중" : "그날 다 쓰지 못함",
    };

    if (status === "done") {
      post.entryId = row.id;
      post.items = [
        { label: ITEM_LABELS.doneWell, text: row.done_well_text, fromPhoto: !!row.done_well_from_photo },
        { label: ITEM_LABELS.endured, text: row.endured_text, fromPhoto: !!row.endured_from_photo },
        { label: ITEM_LABELS.wordToMe, text: row.word_to_me_text, fromPhoto: !!row.word_to_me_from_photo },
      ];
      post.reactionCount = await countReactions(row.id);
      post.viewerReacted = viewerId ? await hasReacted(row.id, viewerId) : false;
    }
    posts.push(post);
  }
  res.json(posts);
}));

// --- personal entries (no group required) -------------------------------------

app.get("/api/persons/:personId/stats", route(async (req, res) => {
  const person = await requirePerson(req, res, req.params.personId);
  if (!person) return;
  res.json({ totalDays: await countEntryDaysForPerson(person.id) });
}));

// Deprecated alias for clients still running the pre-"total days" bundle.
// A PWA can hold an old bundle until its service worker updates, and a 404
// here would render a bare "0" where a real count belongs; the number is
// right, only the old screen's wording around it is stale.
app.get("/api/persons/:personId/streak", route(async (req, res) => {
  const person = await requirePerson(req, res, req.params.personId);
  if (!person) return;
  res.json({ streak: await countEntryDaysForPerson(person.id) });
}));

app.get("/api/persons/:personId/entries", route(async (req, res) => {
  const person = await requirePerson(req, res, req.params.personId);
  if (!person) return;

  const month = req.query.month;
  if (!isValidMonth(month)) return res.status(400).json({ error: "month는 YYYY-MM 형식이어야 해요." });

  const map = {};
  for (const row of await listEntriesForMonth(person.id, month)) {
    const status = statusForRow(row);
    if (status !== "none") map[row.entry_date] = status;
  }
  res.json(map);
}));

app.get("/api/persons/:personId/entries/:date", route(async (req, res) => {
  const person = await requirePerson(req, res, req.params.personId);
  if (!person) return;

  if (!isValidDate(req.params.date)) return res.status(400).json({ error: "date는 YYYY-MM-DD 형식이어야 해요." });
  res.json(rowToEntryPayload(await getEntry(person.id, req.params.date)));
}));

app.put("/api/persons/:personId/entries/:date", route(async (req, res) => {
  const person = await requirePerson(req, res, req.params.personId);
  if (!person) return;

  if (!isValidDate(req.params.date)) return res.status(400).json({ error: "date는 YYYY-MM-DD 형식이어야 해요." });

  const date = req.params.date;
  // Phones abroad can be a few hours ahead of Korea, so allow one day of slack.
  if (date > kstDateISO(1)) return res.status(400).json({ error: "미래 날짜에는 쓸 수 없어요." });

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const existing = await getEntry(person.id, date);

  // `base` is the updatedAt the client last loaded (null = "there was no
  // entry"). If the entry has changed since — another device, or a screen
  // that never finished loading — refuse rather than overwrite what's stored.
  if (Object.hasOwn(body, "base")) {
    const current = existing ? existing.updated_at : null;
    if ((body.base ?? null) !== current) {
      return res.status(409).json({
        error: "다른 곳에서 바뀐 기록이 있어 저장하지 않았어요. 최신 기록을 다시 불러올게요.",
        entry: rowToEntryPayload(existing),
      });
    }
  }

  // Only the items present in the request change; an omitted item keeps what
  // is stored. (The previous bundle always sends all three, so for it this is
  // the same full replace as before.)
  const fields = {};
  for (const [key, column, prefix] of ENTRY_ITEMS) {
    const storedText = existing ? existing[`${column}_text`] : "";
    const storedFromPhoto = existing ? !!existing[`${column}_from_photo`] : false;
    const input = body[key];

    if (input === undefined) {
      fields[`${prefix}Text`] = storedText;
      fields[`${prefix}FromPhoto`] = storedFromPhoto;
      continue;
    }
    if (input !== null && typeof input !== "object") return res.status(400).json({ error: "잘못된 요청이에요." });
    const text = input?.text ?? "";
    if (typeof text !== "string") return res.status(400).json({ error: "잘못된 요청이에요." });
    // Text that is already stored is never rejected for its length.
    if (text !== storedText && text.length > MAX_ITEM_CHARS) {
      return res.status(400).json({ error: `한 칸에 ${MAX_ITEM_CHARS}자까지 쓸 수 있어요.` });
    }
    fields[`${prefix}Text`] = text;
    fields[`${prefix}FromPhoto`] = !!input?.fromPhoto;
  }

  const row = await upsertEntry(person.id, date, fields);

  res.json({
    entry: rowToEntryPayload(row),
    completed: statusForRow(row) === "done",
    totalDays: await countEntryDaysForPerson(person.id),
  });
}));

// --- reactions (group-scoped: only fellow group members can react) -----------

app.post("/api/groups/:code/entries/:entryId/react", route(async (req, res) => {
  const group = await requireGroup(req, res);
  if (!group) return;

  const entryId = Number(req.params.entryId);
  const entry = await getEntryById(entryId);
  if (!entry || !(await isPersonInGroup(entry.person_id, group.id))) {
    return res.status(404).json({ error: "게시물을 찾을 수 없어요." });
  }

  const reactingPerson = await requirePerson(req, res, req.body?.personId);
  if (!reactingPerson) return;
  if (!(await isPersonInGroup(reactingPerson.id, group.id))) {
    return res.status(403).json({ error: "이 그룹의 멤버만 반응할 수 있어요." });
  }

  res.json(await toggleReaction(entryId, reactingPerson.id));
}));

// ---------------------------------------------------------------------------
// Serve the built client (production: `npm run build` output) as static files.
// Placed after all /api routes so API responses always take priority.
// ---------------------------------------------------------------------------

app.use("/api", (req, res) => res.status(404).json({ error: "없는 주소예요." }));

const clientDist = path.join(__dirname, "../client/dist");
app.use(express.static(clientDist));
app.get(/^(?!\/api\/).*/, (req, res) => {
  res.sendFile(path.join(clientDist, "index.html"));
});

// Last stop for anything a handler threw or rejected with.
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err?.type === "entity.too.large") {
    const isPhoto = req.path === "/api/ocr";
    return res.status(413).json({ error: isPhoto ? "사진이 너무 커요. 더 작은 사진으로 다시 시도해주세요." : "내용이 너무 길어요." });
  }
  if (err?.type === "entity.parse.failed" || err?.status === 400) {
    return res.status(400).json({ error: "잘못된 요청이에요." });
  }
  console.error(`[server] ${req.method} ${req.path} failed:`, err);
  res.status(500).json({ error: "서버에 잠깐 문제가 생겼어요. 잠시 후 다시 시도해주세요." });
});

// Tests import the app and listen on their own port.
if (!process.env.NO_LISTEN) {
  const port = Number(process.env.PORT) || Number(process.env.SERVER_PORT) || 5175;
  app.listen(port, "0.0.0.0", () => {
    console.log(`[server] listening on http://0.0.0.0:${port}${requireDeviceKey() ? " (device key required)" : ""}`);
  });
}

export default app;
