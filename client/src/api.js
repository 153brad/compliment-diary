import { getDeviceKey } from "./state/session.js";

/** Rejects with an Error carrying `status` and the parsed `body` (when the
 * server answered), or `network: true` (when it could not be reached). */
async function request(path, options = {}) {
  const headers = { "Content-Type": "application/json" };
  const deviceKey = getDeviceKey();
  if (deviceKey) headers["X-Device-Key"] = deviceKey;

  let res;
  try {
    res = await fetch(`/api${path}`, { ...options, headers });
  } catch {
    const err = new Error("서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해주세요.");
    err.network = true;
    throw err;
  }
  const isJson = (res.headers.get("content-type") || "").includes("application/json");
  const body = isJson ? await res.json().catch(() => null) : null;
  if (!res.ok) {
    const err = new Error(body?.error || "요청을 처리하지 못했어요.");
    err.status = res.status;
    err.body = body;
    throw err;
  }
  return body;
}

export function recognizePhoto(imageBase64, mediaType) {
  return request("/ocr", { method: "POST", body: JSON.stringify({ imageBase64, mediaType }) });
}

export function createPerson(deviceKey, displayName) {
  return request("/persons", { method: "POST", body: JSON.stringify({ deviceKey, displayName }) });
}

export function createGroup(deviceKey, displayName, groupName) {
  return request("/groups", { method: "POST", body: JSON.stringify({ deviceKey, displayName, groupName }) });
}

export function joinGroup(groupCode, deviceKey, displayName) {
  return request(`/groups/${encodeURIComponent(groupCode)}/join`, {
    method: "POST",
    body: JSON.stringify({ deviceKey, displayName }),
  });
}

export function leaveGroup(groupCode, personId) {
  return request(`/groups/${encodeURIComponent(groupCode)}/leave`, {
    method: "POST",
    body: JSON.stringify({ personId }),
  });
}

export function fetchMyGroups(personId) {
  return request(`/persons/${personId}/groups`);
}

export function fetchMembers(groupCode) {
  return request(`/groups/${encodeURIComponent(groupCode)}/members`);
}

export function fetchFeed(groupCode, viewerId, date) {
  const params = new URLSearchParams({ viewerId: String(viewerId ?? "") });
  if (date) params.set("date", date);
  return request(`/groups/${encodeURIComponent(groupCode)}/feed?${params.toString()}`);
}

export function fetchStats(personId) {
  return request(`/persons/${personId}/stats`);
}

export function fetchRecoveryCode(personId) {
  return request(`/persons/${personId}/recovery-code`);
}

export function recoverByCode(recoveryCode) {
  return request(`/recover`, { method: "POST", body: JSON.stringify({ recoveryCode }) });
}

export function fetchMonthStatus(personId, monthKey) {
  return request(`/persons/${personId}/entries?month=${encodeURIComponent(monthKey)}`);
}

export function fetchEntry(personId, dateKey) {
  return request(`/persons/${personId}/entries/${dateKey}`);
}

/** `payload` holds only the items that changed, plus `base`: the `updatedAt`
 * this device last loaded for that day (null when there was no entry). The
 * server answers 409 with the current entry if it has changed since. */
export function saveEntry(personId, dateKey, payload) {
  return request(`/persons/${personId}/entries/${dateKey}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function toggleReaction(groupCode, entryId, personId) {
  return request(`/groups/${encodeURIComponent(groupCode)}/entries/${entryId}/react`, {
    method: "POST",
    body: JSON.stringify({ personId }),
  });
}
