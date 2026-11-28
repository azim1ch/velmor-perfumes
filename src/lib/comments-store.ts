/**
 * Хранилище комментариев (только сервер).
 *
 * На Netlify комментарии сохраняются в Netlify Blobs (встроенное бесплатное хранилище,
 * настраивать ничего не нужно). На компьютере и на обычном Node-хостинге — в файл
 * data/comments.json (путь можно поменять переменной COMMENTS_FILE).
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { getStore } from "@netlify/blobs";
import type { PublicComment } from "./comment-rules";

export type StoredComment = PublicComment & { slug: string; lang: "ru" | "uz" };

interface Backend {
  list(slug?: string): Promise<StoredComment[]>;
  add(c: StoredComment): Promise<void>;
  remove(slug: string, id: string): Promise<boolean>;
}

const MAX_PER_PRODUCT = 200;

const newestFirst = (a: StoredComment, b: StoredComment) => b.createdAt.localeCompare(a.createdAt);

// ---------- Netlify Blobs: один комментарий = один ключ "<slug>/<id>" ----------
function blobsBackend(): Backend {
  const store = getStore({ name: "velmor-comments", consistency: "strong" });
  return {
    async list(slug) {
      const { blobs } = await store.list(slug ? { prefix: `${slug}/` } : {});
      const items = await Promise.all(
        blobs.map((b) => store.get(b.key, { type: "json" }) as Promise<StoredComment | null>),
      );
      return items.filter((x): x is StoredComment => !!x).sort(newestFirst);
    },
    async add(c) {
      await store.setJSON(`${c.slug}/${c.id}`, c);
    },
    async remove(slug, id) {
      const key = `${slug}/${id}`;
      const exists = await store.get(key, { type: "json" });
      if (!exists) return false;
      await store.delete(key);
      return true;
    },
  };
}

// ---------- Файл JSON (локально и на обычном Node-хостинге) ----------
function fileBackend(): Backend {
  const file = process.env.COMMENTS_FILE?.trim() || path.join(process.cwd(), "data", "comments.json");
  let queue: Promise<unknown> = Promise.resolve();

  const read = async (): Promise<StoredComment[]> => {
    try {
      const data = JSON.parse(await fs.readFile(file, "utf8"));
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  };
  const write = async (all: StoredComment[]) => {
    await fs.mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(all, null, 2), "utf8");
    await fs.rename(tmp, file);
  };
  // записи по очереди, чтобы два одновременных комментария не затёрли друг друга
  const locked = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = queue.then(fn, fn);
    queue = run.catch(() => undefined);
    return run;
  };

  return {
    async list(slug) {
      const all = await read();
      return (slug ? all.filter((c) => c.slug === slug) : all).sort(newestFirst);
    },
    add: (c) =>
      locked(async () => {
        const all = await read();
        all.push(c);
        await write(all);
      }),
    remove: (slug, id) =>
      locked(async () => {
        const all = await read();
        const next = all.filter((c) => !(c.slug === slug && c.id === id));
        if (next.length === all.length) return false;
        await write(next);
        return true;
      }),
  };
}

let cached: Backend | null = null;
let cachedKind: "netlify-blobs" | "file" = "file";

/** Выбирает хранилище: Netlify Blobs, если сайт запущен на Netlify, иначе файл. */
function backend(): Backend {
  if (cached) return cached;
  try {
    cached = blobsBackend();
    cachedKind = "netlify-blobs";
  } catch {
    // окружение Netlify не найдено (локальный запуск) — работаем с файлом
    cached = fileBackend();
    cachedKind = "file";
  }
  return cached;
}

export function storageKind() {
  backend();
  return cachedKind;
}

export async function listComments(slug?: string, limit = MAX_PER_PRODUCT): Promise<StoredComment[]> {
  return (await backend().list(slug)).slice(0, limit);
}

export async function addComment(c: StoredComment): Promise<void> {
  await backend().add(c);
}

export async function removeComment(slug: string, id: string): Promise<boolean> {
  return backend().remove(slug, id);
}

export function newCommentId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function toPublic(c: StoredComment): PublicComment {
  return { id: c.id, name: c.name, text: c.text, createdAt: c.createdAt };
}
