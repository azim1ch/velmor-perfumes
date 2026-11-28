import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getProduct } from "@/data/catalog";
import { listComments, removeComment, storageKind } from "@/lib/comments-store";
import { clientIp, makeRateLimiter } from "@/lib/telegram";

/**
 * Управление комментариями для владельца. Ключ передаётся в заголовке x-admin-key
 * и должен совпадать с переменной окружения COMMENTS_ADMIN_KEY.
 *   GET    /api/comments/admin                 — все комментарии
 *   DELETE /api/comments/admin?slug=..&id=..   — удалить комментарий
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const tooManyAttempts = makeRateLimiter(20, 10 * 60 * 1000);

function check(req: Request): NextResponse | null {
  const expected = process.env.COMMENTS_ADMIN_KEY?.trim();
  if (!expected) return NextResponse.json({ ok: false, error: "admin_not_configured" }, { status: 503 });
  if (tooManyAttempts(clientIp(req))) return NextResponse.json({ ok: false, error: "rate_limited" }, { status: 429 });
  const given = req.headers.get("x-admin-key") ?? "";
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  return null;
}

export async function GET(req: Request) {
  const denied = check(req);
  if (denied) return denied;
  const comments = (await listComments(undefined, 1000)).map((c) => {
    const p = getProduct(c.slug);
    return { ...c, product: p ? `${p.brand} ${p.name}` : c.slug };
  });
  return NextResponse.json({ ok: true, storage: storageKind(), comments }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(req: Request) {
  const denied = check(req);
  if (denied) return denied;
  const sp = new URL(req.url).searchParams;
  const slug = sp.get("slug") ?? "";
  const id = sp.get("id") ?? "";
  if (!slug || !id) return NextResponse.json({ ok: false, error: "bad_request" }, { status: 400 });
  const removed = await removeComment(slug, id);
  return NextResponse.json({ ok: removed }, { status: removed ? 200 : 404 });
}
