const STORAGE_PREFIX = "erplms.rememberedLogin";

type RememberedLogin = {
  email: string;
};

function storageKey(orgSlug?: string) {
  return orgSlug ? `${STORAGE_PREFIX}.${orgSlug}` : STORAGE_PREFIX;
}

export function loadRememberedLogin(orgSlug?: string): RememberedLogin | null {
  try {
    const raw = localStorage.getItem(storageKey(orgSlug));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { email?: unknown; password?: unknown };
    if (typeof parsed.email !== "string") {
      return null;
    }
    return { email: parsed.email };
  } catch {
    return null;
  }
}

export function saveRememberedLogin(email: string, orgSlug?: string) {
  localStorage.setItem(storageKey(orgSlug), JSON.stringify({ email }));
}

export function clearRememberedLogin(orgSlug?: string) {
  localStorage.removeItem(storageKey(orgSlug));
}
