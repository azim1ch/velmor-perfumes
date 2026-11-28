import { NextResponse } from "next/server";
import { getProduct } from "@/data/catalog";
import { cleanName, cleanText, validateComment } from "@/lib/comment-rules";
import { addComment, listComments, newCommentId, toPublic, type StoredComment } from "@/lib/comments-store";
import { clientIp, makeRateLimiter, sendToManager } from "@/lib/telegram";

/**
 * GET  /api/comments?slug=<товар>  — комментарии к аромату (новые сверху)
 * POST /api/comments               — добавить комментарий { slug, name, text, lang }
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const rateLimited = makeRateLimiter(3, 10 * 60 * 1000); // не больше 3 комментариев за 10 минут с одного адреса

function fail(error: string, status: number, extra?: object) {
  return NextResponse.json({ ok: false, error, ...extra }, { status });
}

export async function GET(req: Request) {
  const slug = new URL(req.url).searchParams.get("slug") ?? "";
  if (!getProduct(slug)) return fail("unknown_product", 404);
  try {
    const comments = (await listComments(slug)).map(toPublic);
    return NextResponse.json({ ok: true, comments }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[comments] list failed:", e);
    return fail("storage_error", 500);
  }
}

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return fail("bad_request", 400);
  }

  // Ловушка для спам-ботов
  if (typeof body.website === "string" && body.website.trim()) return NextResponse.json({ ok: true, comment: null });

  const slug = typeof body.slug === "string" ? body.slug : "";
  const product = getProduct(slug);
  if (!product) return fail("unknown_product", 404);

  const name = cleanName(body.name);
  const text = cleanText(body.text);
  const errors = validateComment(name, text);
  if (Object.keys(errors).length) return fail("invalid", 400, { errors });

  if (rateLimited(clientIp(req))) return fail("rate_limited", 429);

  const comment: StoredComment = {
    id: newCommentId(),
    slug,
    name,
    text,
    lang: body.lang === "uz" ? "uz" : "ru",
    createdAt: new Date().toISOString(),
  };

  try {
    await addComment(comment);
  } catch (e) {
    console.error("[comments] save failed:", e);
    return fail("storage_error", 500);
  }

  // Уведомление менеджеру (если бот настроен). Ошибка уведомления не мешает комментарию.
  const origin = new URL(req.url).origin;
  await sendToManager(
    [
      "💬 Новый комментарий на сайте VELMOR PERFUMES",
      `Аромат: ${product.brand} ${product.name}`,
      `Имя: ${name}`,
      "",
      text,
      "",
      `Удалить или посмотреть все: ${origin}/admin/comments`,
    ].join("\n"),
  );

  return NextResponse.json({ ok: true, comment: toPublic(comment) });
}
