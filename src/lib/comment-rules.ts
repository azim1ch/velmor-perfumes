/** Правила для комментариев — общие для браузера и сервера. */

export const COMMENT_LIMITS = { nameMin: 2, nameMax: 40, textMin: 3, textMax: 1000 } as const;

export type CommentErrors = Partial<Record<"name" | "text" | "links", true>>;

/** Публичный вид комментария (без служебных полей). */
export type PublicComment = {
  id: string;
  name: string;
  text: string;
  createdAt: string;
};

// Ссылки запрещены: это главный источник спама
const LINK_RE = /(https?:\/\/|www\.|t\.me\/|@\w{4,}bot\b|\b[a-z0-9-]+\.(com|ru|uz|net|org|io|xyz|info|site|shop)\b)/i;

export function cleanName(v: unknown): string {
  return (typeof v === "string" ? v : "").trim().replace(/\s+/g, " ");
}

export function cleanText(v: unknown): string {
  return (typeof v === "string" ? v : "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function validateComment(name: string, text: string): CommentErrors {
  const errors: CommentErrors = {};
  if (name.length < COMMENT_LIMITS.nameMin || name.length > COMMENT_LIMITS.nameMax) errors.name = true;
  if (text.length < COMMENT_LIMITS.textMin || text.length > COMMENT_LIMITS.textMax) errors.text = true;
  if (LINK_RE.test(name) || LINK_RE.test(text)) errors.links = true;
  return errors;
}
