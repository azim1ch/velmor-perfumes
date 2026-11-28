"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";

type AdminComment = {
  id: string;
  slug: string;
  name: string;
  text: string;
  lang: string;
  createdAt: string;
  product: string;
};

const KEY = "velmor:admin-key";

/** Страница владельца: просмотр и удаление комментариев (только на русском). */
export function AdminComments({ configured }: { configured: boolean }) {
  const [key, setKey] = useState("");
  const [authed, setAuthed] = useState(false);
  const [items, setItems] = useState<AdminComment[]>([]);
  const [storage, setStorage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (k: string) => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/comments/admin", { headers: { "x-admin-key": k }, cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (res.status === 401) throw new Error("Неверный ключ.");
      if (res.status === 429) throw new Error("Слишком много попыток. Подождите 10 минут.");
      if (!res.ok || !data?.ok) throw new Error("Не удалось загрузить комментарии.");
      setItems(data.comments);
      setStorage(data.storage);
      setAuthed(true);
      try {
        sessionStorage.setItem(KEY, k);
      } catch {
        /* не страшно */
      }
    } catch (e) {
      setAuthed(false);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(KEY);
      if (saved && configured) {
        setKey(saved);
        void load(saved);
      }
    } catch {
      /* ничего */
    }
  }, [configured, load]);

  const remove = async (c: AdminComment) => {
    if (!window.confirm(`Удалить комментарий «${c.text.slice(0, 60)}» от ${c.name}? Это нельзя отменить.`)) return;
    const res = await fetch(`/api/comments/admin?slug=${encodeURIComponent(c.slug)}&id=${encodeURIComponent(c.id)}`, {
      method: "DELETE",
      headers: { "x-admin-key": key },
    });
    if (res.ok) setItems((prev) => prev.filter((x) => !(x.id === c.id && x.slug === c.slug)));
    else setError("Не удалось удалить комментарий.");
  };

  const onLogin = (e: FormEvent) => {
    e.preventDefault();
    if (key.trim()) void load(key.trim());
  };

  const fmt = new Intl.DateTimeFormat("ru-RU", { dateStyle: "medium", timeStyle: "short" });

  return (
    <div className="container-x max-w-3xl pt-8 sm:pt-12">
      <h1 className="font-serif text-4xl text-cream">Комментарии</h1>
      <p className="mt-2 text-[14px] text-muted">Страница для владельца магазина. Покупатели её не видят.</p>

      {!configured ? (
        <div className="mt-6 rounded-sm bg-surface p-5 text-[15px] leading-relaxed text-cream">
          Управление выключено: не задан ключ <code className="text-gold">COMMENTS_ADMIN_KEY</code>. Добавьте его в{" "}
          <code>.env.local</code> (или в настройки хостинга) и перезапустите сайт. Инструкция есть в README.md.
        </div>
      ) : !authed ? (
        <form onSubmit={onLogin} className="mt-6 flex max-w-md flex-col gap-3 sm:flex-row">
          <label className="flex-1">
            <span className="sr-only">Ключ администратора</span>
            <input
              type="password"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="Ключ администратора"
              autoComplete="current-password"
              className="field"
            />
          </label>
          <button type="submit" disabled={busy} className="btn-gold">
            {busy ? "Проверяем…" : "Войти"}
          </button>
        </form>
      ) : (
        <>
          <p className="mt-6 text-[14px] text-muted">
            Всего: <span className="font-semibold text-cream">{items.length}</span> · хранилище:{" "}
            {storage === "netlify-blobs" ? "Netlify Blobs" : "файл data/comments.json"}
          </p>
          {items.length === 0 ? (
            <p className="mt-6 rounded-sm bg-surface px-5 py-8 text-center text-muted">Комментариев пока нет.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {items.map((c) => (
                <li key={`${c.slug}/${c.id}`} className="rounded-sm bg-surface p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <Link href={`/product/${c.slug}`} className="text-[13px] font-medium text-gold hover:underline">
                      {c.product}
                    </Link>
                    <span className="text-[12px] text-muted">
                      {fmt.format(new Date(c.createdAt))} · {c.lang.toUpperCase()}
                    </span>
                  </div>
                  <p className="mt-2 text-[15px] font-semibold text-cream">{c.name}</p>
                  <p className="mt-1 whitespace-pre-line break-words text-[15px] text-cream/90">{c.text}</p>
                  <button
                    type="button"
                    onClick={() => remove(c)}
                    className="mt-3 rounded-sm border border-[#E8796F]/60 px-3 py-1.5 text-[13px] font-medium text-[#F0948B] hover:bg-[#E8796F]/10"
                  >
                    Удалить
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="mt-4 text-[14px] text-[#F0948B]">
          {error}
        </p>
      )}
    </div>
  );
}
