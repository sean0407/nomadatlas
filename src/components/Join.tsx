"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { getCopy } from "@/i18n";
import type { Locale } from "@/i18n/locales";
import { MAX_NICKNAME } from "@/spots/limits";
import { send } from "./api";

const KEY = "nomadatlas:invite";
let memory = "";
/** 存不進 sessionStorage 時以記憶體為準，才不會讀回上一個邀請碼 */
let onlyMemory = false;
const listeners = new Set<() => void>();
const stored = () => {
  if (onlyMemory) return memory;
  try {
    return sessionStorage.getItem(KEY) ?? memory;
  } catch {
    return memory;
  }
};
const store = (code: string) => {
  memory = code;
  try {
    if (code) sessionStorage.setItem(KEY, code);
    else sessionStorage.removeItem(KEY);
    onlyMemory = false;
  } catch {
    onlyMemory = true;
    // 不能存就只放記憶體；重新整理後要再打開一次連結
  }
  listeners.forEach((l) => l());
};
/**
 * 邀請碼放在網址 # 後面，瀏覽器不會把它送到伺服器。讀到後立刻從網址拿掉，不留在瀏覽紀錄與網址列；
 * 改放這個分頁的 sessionStorage，切換語言或重新整理還能用，關掉分頁就沒有了。
 */
const takeHash = () => {
  const code = window.location.hash.slice(1);
  if (!code) return;
  window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  store(code);
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  window.addEventListener("hashchange", takeHash);
  takeHash();
  return () => {
    listeners.delete(l);
    window.removeEventListener("hashchange", takeHash);
  };
};
/** null＝還不知道（靜態頁或剛載入） */
const useCode = () => useSyncExternalStore(subscribe, () => window.location.hash.slice(1) || stored(), () => null);

export function Join({ locale }: { locale: Locale }) {
  const copy = getCopy(locale);
  const t = copy.join;
  const router = useRouter();
  const code = useCode();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errors: Record<string, string> = { invalid: t.invalid, taken: t.taken, bad_name: t.badName, limited: t.limited, already: t.already };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const r = await send("POST", "/api/join", { code, nickname: name });
    if (r.ok) {
      router.replace(`/${locale}/me`);
      return store("");
    }
    setBusy(false);
    setError(r.error);
  };
  return (
    <>
      <div className="page-title">
        <h1>{t.title}</h1>
        <p className="lede">{t.lede}</p>
      </div>
      {code === "" ? <p className="notice" data-testid="join-missing">{t.missing}</p> : (
        <form className="stack" onSubmit={submit}>
          <div className="field">
            <label htmlFor="nickname">{t.nickname}</label>
            <input id="nickname" value={name} required maxLength={MAX_NICKNAME} autoComplete="off" aria-describedby="nickname-hint" onChange={(e) => setName(e.target.value)} />
            <p className="hint" id="nickname-hint">{t.nicknameHint}</p>
          </div>
          <p className="hint">{t.keep}</p>
          <button className="button button--primary" disabled={busy || !code} data-testid="join-submit">{busy ? t.submitting : t.submit}</button>
          {error ? <p className="notice notice--warn" role="alert">{errors[error] ?? t.failed} {error === "already" ? <Link href={`/${locale}/me`}>{copy.nav.me}</Link> : null}</p> : null}
        </form>
      )}
    </>
  );
}
