"use client";
export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: string };

let last: Promise<unknown> = Promise.resolve();
/**
 * 寫入一個一個來（跨分頁）。第一次寫入時伺服器才發裝置身分，兩個請求同時送出會拿到兩個身分，
 * 其中一個留下的資料就再也刪不掉；快速改答案時也才會依按下的順序存。
 */
function inTurn<T>(run: () => Promise<T>): Promise<T> {
  const next = last.then(() => acrossTabs(run));
  last = next.catch(() => undefined);
  return next;
}

/** 拿不到跨分頁的鎖（瀏覽器不支援、不允許，或等太久）就直接送，不讓使用者卡在「送出中」 */
async function acrossTabs<T>(run: () => Promise<T>): Promise<T> {
  let started = false;
  const once = () => {
    started = true;
    return run();
  };
  try {
    if (navigator.locks) return (await navigator.locks.request("nomadatlas:write", { signal: AbortSignal.timeout(25_000) }, once)) as T;
  } catch (e) {
    if (started) throw e;
  }
  return once();
}

/** 呼叫寫入 API；連線失敗與伺服器錯誤都回傳代碼，由畫面決定怎麼說明 */
export function send<T = Record<string, unknown>>(method: "POST" | "DELETE", url: string, body?: unknown): Promise<ApiResult<T>> {
  return inTurn(() => request<T>(method, url, body));
}

async function request<T>(method: string, url: string, body: unknown): Promise<ApiResult<T>> {
  try {
    // 有逾時，免得一個卡住的請求讓後面的都送不出去
    const res = await fetch(url, {
      signal: AbortSignal.timeout(20_000), method, credentials: "same-origin",
      ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
    const data = (await res.json().catch(() => ({}))) as T & { error?: string };
    return res.ok ? { ok: true, data } : { ok: false, error: data.error ?? "server" };
  } catch {
    return { ok: false, error: "network" };
  }
}
