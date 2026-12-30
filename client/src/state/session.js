const DEVICE_KEY_STORAGE = "compliment-diary:device-key";
const PERSON_STORAGE = "compliment-diary:person";

/** A permanent per-browser identity. Created once, never cleared by leaving
 * a group — only the person's group memberships change, not who they are. */
// Kept in memory too, so the key still reaches the server when localStorage
// is unavailable and the key only lives for this page.
let currentDeviceKey = null;

export function getOrCreateDeviceKey() {
  try {
    let key = localStorage.getItem(DEVICE_KEY_STORAGE);
    if (!key) {
      key = crypto.randomUUID();
      localStorage.setItem(DEVICE_KEY_STORAGE, key);
    }
    currentDeviceKey = key;
    return key;
  } catch {
    // localStorage unavailable (private mode etc.) — fall back to a
    // session-lifetime key so the app still works, just without persistence.
    if (!currentDeviceKey) currentDeviceKey = crypto.randomUUID();
    return currentDeviceKey;
  }
}

/** The key sent with every request so the server can tell this device is the
 * owner of the records it asks for. Never creates one. */
export function getDeviceKey() {
  if (currentDeviceKey) return currentDeviceKey;
  try {
    currentDeviceKey = localStorage.getItem(DEVICE_KEY_STORAGE);
  } catch {
    // ignore
  }
  return currentDeviceKey;
}

/** { personId, displayName, activeGroupCode, activeGroupId, activeGroupName } */
/** Overwrites the local device identity — used when a recovery code adopts
 * the identity that was originally created on a different device/browser. */
export function setDeviceKey(key) {
  currentDeviceKey = key;
  try {
    localStorage.setItem(DEVICE_KEY_STORAGE, key);
  } catch {
    // ignore
  }
}

export function loadPersonSession() {
  try {
    const raw = localStorage.getItem(PERSON_STORAGE);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.personId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function savePersonSession(session) {
  try {
    localStorage.setItem(PERSON_STORAGE, JSON.stringify(session));
  } catch {
    // ignore quota / privacy-mode errors
  }
}

export function clearPersonSession() {
  try {
    localStorage.removeItem(PERSON_STORAGE);
  } catch {
    // ignore
  }
}
