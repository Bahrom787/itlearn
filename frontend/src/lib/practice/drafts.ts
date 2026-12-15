/**
 * Per-language drafts kept in localStorage. The backend stores only the last draft
 * (PUT /tasks/{slug}/draft), so switching languages would otherwise lose the other one.
 */

const PREFIX = "itlearn:draft:";

function key(slug: string, language: string) {
  return `${PREFIX}${slug}:${language}`;
}

export function readLocalDraft(slug: string, language: string): string | null {
  try {
    return window.localStorage.getItem(key(slug, language));
  } catch {
    return null;
  }
}

export function writeLocalDraft(slug: string, language: string, code: string): void {
  try {
    window.localStorage.setItem(key(slug, language), code);
  } catch {
    /* storage full or disabled: the server draft still works */
  }
}

export function clearLocalDraft(slug: string, language: string): void {
  try {
    window.localStorage.removeItem(key(slug, language));
  } catch {
    /* ignore */
  }
}

/**
 * Initial drafts for every language of a task: the server draft wins for its language,
 * then a local draft, then the starter.
 */
export function initialDrafts(
  slug: string,
  starters: Record<string, string>,
  languages: string[],
  serverDraft: { code: string; language: string | null } | null,
  defaultLanguage: string,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const lang of languages) {
    out[lang] = readLocalDraft(slug, lang) ?? starters[lang] ?? "";
  }
  if (serverDraft) out[serverDraft.language || defaultLanguage] = serverDraft.code;
  return out;
}
