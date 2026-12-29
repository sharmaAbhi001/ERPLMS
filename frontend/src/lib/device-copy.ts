import { ApiError } from "@/lib/api";

/**
 * The last good copy of a small list, kept on this device for one person, so a teacher can
 * still open the class when the internet is gone. Removed when they sign out.
 */
const PREFIX = "erplms-copy:";

export async function withCopy<T>(userId: number, name: string, load: () => Promise<T>): Promise<{ data: T; old: boolean }> {
  const key = `${PREFIX}${userId}:${name}`;
  try {
    const data = await load();
    try {
      localStorage.setItem(key, JSON.stringify(data));
    } catch {
      // No room: the page still works while the internet does.
    }
    return { data, old: false };
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 0) throw e;
    const text = localStorage.getItem(key);
    if (!text) throw e;
    return { data: JSON.parse(text) as T, old: true };
  }
}

export function forgetCopies() {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX)) localStorage.removeItem(key);
  } catch {
    // Storage is off, so nothing was kept.
  }
}
