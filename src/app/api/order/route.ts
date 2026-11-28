import { NextResponse } from "next/server";
import { validateCustomer } from "@/lib/customer";
import { buildManagerMessage, resolveCart, type CartItem } from "@/lib/order";
import { clientIp, makeRateLimiter, sendToManager, telegramConfigured } from "@/lib/telegram";

/**
 * POST /api/order — отправляет заказ менеджеру в Telegram через бота.
 *
 * Нужны переменные окружения (файл .env.local):
 *   TELEGRAM_BOT_TOKEN — токен бота от @BotFather
 *   TELEGRAM_CHAT_ID   — id чата менеджера (узнать: npm run telegram:chat-id)
 * Цены пересчитываются на сервере по каталогу: присланным из браузера суммам не доверяем.
 */

export const runtime = "nodejs";

const rateLimited = makeRateLimiter(5, 10 * 60 * 1000);

function fail(error: string, status: number) {
  return NextResponse.json({ ok: false, error }, { status });
}

export async function POST(req: Request) {
  if (!telegramConfigured()) return fail("not_configured", 503);

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return fail("bad_request", 400);
  }

  // Ловушка для ботов: скрытое поле, которое человек не заполняет
  if (typeof body.website === "string" && body.website.trim()) return NextResponse.json({ ok: true });

  if (rateLimited(clientIp(req))) return fail("rate_limited", 429);

  const check = validateCustomer((body.customer ?? {}) as Record<string, unknown>);
  if (!check.ok) return fail("invalid_customer", 400);

  const lang = body.lang === "uz" ? "uz" : "ru";
  const rawItems = Array.isArray(body.items) ? body.items.slice(0, 50) : [];
  const items: CartItem[] = rawItems
    .filter(
      (x): x is CartItem =>
        !!x &&
        typeof x === "object" &&
        typeof (x as CartItem).slug === "string" &&
        Number.isInteger((x as CartItem).ml) &&
        Number.isInteger((x as CartItem).qty) &&
        (x as CartItem).qty >= 1 &&
        (x as CartItem).qty <= 99,
    )
    .map((x) => ({ slug: x.slug, ml: x.ml, qty: x.qty }));

  const lines = resolveCart(items);
  if (!lines.length || lines.length !== rawItems.length) return fail("invalid_cart", 400);

  const sent = await sendToManager(buildManagerMessage(lines, check.customer, lang));
  if (!sent) return fail("send_failed", 502);

  return NextResponse.json({ ok: true });
}
