const TOKEN_STORAGE_KEY = "guestra_auth_tokens";
const USER_STORAGE_KEY = "guestra_auth_user";

let memoryTokens = { access: "", refresh: "" };
let memoryUser = null;

function safeStorage() {
  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      return window.sessionStorage;
    }
  } catch {
    // Ignore storage access errors in restricted environments.
  }
  return null;
}

export function getStoredTokens() {
  const storage = safeStorage();
  if (!storage) return memoryTokens;
  try {
    const raw = storage.getItem(TOKEN_STORAGE_KEY);
    if (!raw) return { access: "", refresh: "" };
    const parsed = JSON.parse(raw);
    return {
      access: parsed?.access || "",
      refresh: parsed?.refresh || "",
    };
  } catch {
    return memoryTokens;
  }
}

export function setStoredTokens({ access = "", refresh = "" }) {
  memoryTokens = { access, refresh };
  const storage = safeStorage();
  if (!storage) return;
  try {
    storage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(memoryTokens));
  } catch {
    // Fallback to in-memory tokens.
  }
}

export function getStoredUser() {
  const storage = safeStorage();
  if (!storage) return memoryUser;
  try {
    const raw = storage.getItem(USER_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return memoryUser;
  }
}

export function setStoredUser(user) {
  memoryUser = user || null;
  const storage = safeStorage();
  if (!storage) return;
  try {
    if (user) {
      storage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
    } else {
      storage.removeItem(USER_STORAGE_KEY);
    }
  } catch {
    // Fallback to in-memory user.
  }
}

export function clearAuthStorage() {
  memoryTokens = { access: "", refresh: "" };
  memoryUser = null;
  const storage = safeStorage();
  if (!storage) return;
  try {
    storage.removeItem(TOKEN_STORAGE_KEY);
    storage.removeItem(USER_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}
