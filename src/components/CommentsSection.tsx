"use client";

import { useEffect, useState, type FormEvent } from "react";
import { cleanName, cleanText, COMMENT_LIMITS, validateComment, type CommentErrors, type PublicComment } from "@/lib/comment-rules";
import { useLang } from "@/i18n/LangProvider";
import { CheckIcon } from "./Icons";

const NAME_KEY = "velmor:comment-name:v1";

type Status = "idle" | "posted" | "rateLimited" | "failed";

/** Комментарии покупателей к аромату. */
export function CommentsSection({ slug }: { slug: string }) {
  const { t, lang } = useLang();
  const [comments, setComments] = useState<PublicComment[] | null>(null);
  const [loadError, setLoadError] = useState(false);

  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [errors, setErrors] = useState<CommentErrors>({});
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<Status>("idle");

  useEffect(() => {
    try {
      setName(window.localStorage.getItem(NAME_KEY) ?? "");
    } catch {
      /* приватный режим */
    }
  }, []);

  useEffect(() => {
    let alive = true;
    setComments(null);
    setLoadError(false);
    fetch(`/api/comments?slug=${encodeURIComponent(slug)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d: { comments: PublicComment[] }) => alive && setComments(d.comments))
      .catch(() => alive && (setLoadError(true), setComments([])));
    return () => {
      alive = false;
    };
  }, [slug]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const n = cleanName(name);
    const tx = cleanText(text);
    const errs = validateComment(n, tx);
    setErrors(errs);
    setStatus("idle");
    if (Object.keys(errs).length) return;

    setSending(true);
    try {
      const res = await fetch("/api/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, name: n, text: tx, lang, website: honeypot }),
      });
      const data = (await res.json().catch(() => null)) as
        | { ok: boolean; comment?: PublicComment | null; error?: string; errors?: CommentErrors }
        | null;
      if (res.status === 429) return setStatus("rateLimited");
      if (!res.ok || !data?.ok) {
        if (data?.errors) setErrors(data.errors);
        return setStatus("failed");
      }
      if (data.comment) setComments((prev) => [data.comment!, ...(prev ?? [])]);
      setText("");
      setStatus("posted");
      try {
        window.localStorage.setItem(NAME_KEY, n);
      } catch {
        /* не страшно */
      }
    } catch {
      setStatus("failed");
    } finally {
      setSending(false);
    }
  };

  const dateFmt = new Intl.DateTimeFormat(lang === "ru" ? "ru-RU" : "uz-Latn-UZ", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const errText = errors.links ? t.comments.errLinks : null;

  return (
    <section aria-labelledby="comments-title" className="mt-14 border-t border-line/70 pt-10 sm:mt-16">
      <h2 id="comments-title" className="font-serif text-[32px] font-medium text-cream sm:text-4xl">
        {t.comments.title}
        {comments && comments.length > 0 && <span className="ml-2 font-sans text-[18px] font-normal text-muted sm:text-xl">({comments.length})</span>}
      </h2>

      <div className="mt-6 grid gap-8 lg:grid-cols-[420px_1fr] lg:gap-14">
        {/* Форма */}
        <form onSubmit={submit} noValidate className="h-fit rounded-sm bg-surface p-5 sm:p-6 lg:sticky lg:top-24">
          <h3 className="font-serif text-2xl text-cream">{t.comments.formTitle}</h3>

          <label className="mt-4 block">
            <span className="text-[13px] font-medium text-cream">{t.comments.name}</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={COMMENT_LIMITS.nameMax}
              autoComplete="given-name"
              placeholder={t.comments.namePh}
              aria-invalid={!!errors.name}
              aria-describedby={errors.name ? "c-err-name" : undefined}
              className={`field mt-1.5 ${errors.name ? "border-[#E8796F]" : ""}`}
            />
            {errors.name && (
              <span id="c-err-name" className="mt-1 block text-[13px] text-[#F0948B]">
                {t.comments.errName}
              </span>
            )}
          </label>

          <label className="mt-3.5 block">
            <span className="text-[13px] font-medium text-cream">{t.comments.text}</span>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={COMMENT_LIMITS.textMax}
              rows={4}
              placeholder={t.comments.textPh}
              aria-invalid={!!errors.text || !!errors.links}
              aria-describedby={errors.text || errors.links ? "c-err-text" : undefined}
              className={`field mt-1.5 h-auto resize-y py-2.5 leading-relaxed ${
                errors.text || errors.links ? "border-[#E8796F]" : ""
              }`}
            />
            <span className="mt-1 flex justify-between gap-3 text-[12px] text-muted">
              <span id="c-err-text" className="text-[#F0948B]">
                {errors.text ? t.comments.errText : errText}
              </span>
              <span className="tabular-nums">
                {text.length}/{COMMENT_LIMITS.textMax}
              </span>
            </span>
          </label>

          {/* ловушка для спам-ботов */}
          <input
            type="text"
            name="website"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
            tabIndex={-1}
            autoComplete="off"
            aria-hidden
            className="absolute -left-[9999px] h-0 w-0 opacity-0"
          />

          <button type="submit" disabled={sending} aria-busy={sending} className="btn-gold mt-4 w-full">
            {sending ? t.comments.sending : t.comments.submit}
          </button>

          <p role="status" aria-live="polite" className="mt-2 min-h-[20px] text-[14px]">
            {status === "posted" && (
              <span className="inline-flex items-center gap-1.5 text-gold">
                <CheckIcon className="h-4 w-4" />
                {t.comments.posted}
              </span>
            )}
            {status === "rateLimited" && <span className="text-[#F0948B]">{t.comments.rateLimited}</span>}
            {status === "failed" && <span className="text-[#F0948B]">{t.comments.failed}</span>}
          </p>
          <p className="mt-1 text-[12px] leading-relaxed text-muted">{t.comments.notice}</p>
        </form>

        {/* Список */}
        <div>
          {comments === null ? (
            <div className="h-24 animate-pulse rounded-sm bg-surface/60" aria-busy="true" />
          ) : loadError ? (
            <p className="text-[15px] text-muted">{t.comments.loadFailed}</p>
          ) : comments.length === 0 ? (
            <p className="rounded-sm border border-dashed border-line px-5 py-8 text-center text-[15px] text-muted">
              {t.comments.empty}
            </p>
          ) : (
            <ul className="divide-y divide-line/70">
              {comments.map((c) => (
                <li key={c.id} className="py-5 first:pt-0">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center self-center rounded-full bg-raised font-serif text-[17px] text-gold">
                      {c.name.charAt(0).toUpperCase()}
                    </span>
                    <span className="text-[15px] font-semibold text-cream">{c.name}</span>
                    <time dateTime={c.createdAt} className="text-[13px] text-muted">
                      {dateFmt.format(new Date(c.createdAt))}
                    </time>
                  </div>
                  <p className="mt-2 whitespace-pre-line break-words pl-11 text-[15px] leading-relaxed text-cream/90">{c.text}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
