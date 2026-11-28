/**
 * Отправка сообщения менеджеру через Telegram-бота (только сервер).
 * Переменные окружения: TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID (см. README.md).
 */

export function telegramConfigured(): boolean {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim() && process.env.TELEGRAM_CHAT_ID?.trim());
}

/** true — Telegram принял сообщение. Ошибки пишутся в лог сервера и не выбрасываются. */
export async function sendToManager(text: string): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!token || !chatId) return false;
  // TELEGRAM_API_BASE нужен только для локальной проверки с тестовым сервером
  const apiBase = process.env.TELEGRAM_API_BASE?.trim() || "https://api.telegram.org";
  try {
    const res = await fetch(`${apiBase}/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json().catch(() => null)) as { ok?: boolean; description?: string } | null;
    if (!res.ok || !data?.ok) {
      console.error("[telegram] error:", res.status, data?.description);
      return false;
    }
    return true;
  } catch (e) {
    console.error("[telegram] request failed:", e);
    return false;
  }
}

/** Простое ограничение частоты запросов в памяти процесса. */
export function makeRateLimiter(max: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  return (key: string): boolean => {
    const now = Date.now();
    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    recent.push(now);
    hits.set(key, recent);
    return recent.length > max;
  };
}

export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
}
