// 創始介紹者：邀請、身分、介紹、感謝、刪除。權杖一律只存雜湊值。
import type { Question } from "@/spots/config";
import type { Hours } from "@/spots/hours";
import type { Introduction, MyIntroduction } from "@/spots/types";
import { saveReportIn } from "./reports";
import type { Sql, Tx } from "./store";
import { deviceKey, hashToken, isToken, newToken } from "./tokens";

/* ---------- 邀請 ---------- */

export async function createInvite(sql: Sql | Tx, days: number, now: Date): Promise<{ id: number; code: string; expiresAt: Date }> {
  const code = newToken();
  const expiresAt = new Date(now.getTime() + days * 86_400_000);
  const [r] = await sql<{ id: string }[]>`insert into public.spot_invites (code_hash, created_at, expires_at) values (${hashToken("invite", code)}, ${now}, ${expiresAt}) returning id`;
  return { id: Number(r!.id), code, expiresAt };
}

/** 用邀請換介紹者身分：一個邀請只能成功一次；暱稱重複時邀請不算用掉 */
export async function join(sql: Sql, p: { code: unknown; nickname: { name: string; key: string }; now: Date }): Promise<{ token: string } | "invalid" | "taken"> {
  if (!isToken(p.code)) return "invalid";
  const code = p.code;
  return sql.begin(async (tx) => {
    // for update：同一個連結同時送出兩次時，第二個會等第一個完成，再看到「已用過」
    const [invite] = await tx<{ id: string }[]>`select id from public.spot_invites
      where code_hash = ${hashToken("invite", code)} and used_at is null and revoked_at is null and expires_at > ${p.now} for update`;
    if (!invite) return "invalid" as const;
    const token = newToken();
    const [who] = await tx`insert into public.spot_introducers (nickname, nickname_key, session_hash, created_at)
      values (${p.nickname.name}, ${p.nickname.key}, ${hashToken("introducer", token)}, ${p.now}) on conflict (nickname_key) do nothing returning id`;
    if (!who) return "taken" as const;
    await tx`update public.spot_invites set used_at = ${p.now} where id = ${invite.id}`;
    return { token };
  }) as Promise<{ token: string } | "invalid" | "taken">;
}

/* ---------- 身分 ---------- */

export interface Introducer {
  id: string;
  nickname: string;
  /** 被管理者隱藏：不能再發布，但仍可以刪除自己的資料 */
  hidden: boolean;
}

export async function findIntroducer(sql: Sql, token: string | null | undefined): Promise<Introducer | null> {
  if (!isToken(token)) return null;
  const [r] = await sql<Introducer[]>`select id, nickname, hidden_at is not null as hidden from public.spot_introducers where session_hash = ${hashToken("introducer", token)}`;
  return r ? { ...r } : null;
}

/* ---------- 介紹 ---------- */

export interface NewIntroduction {
  spotId: string;
  introducerId: string;
  device: string;
  answers: [Question, boolean][];
  tip: string | null;
  /** undefined＝這次沒有提到營業時間，保留原本的內容與確認時間；null＝清掉 */
  hours: Hours | null | undefined;
  onSite: boolean;
  now: Date;
}

/** 新增或更新一則介紹，連同回答一起存（全部成功或全部不存）。已被隱藏的介紹更新後仍然隱藏；比現有內容早送出的請求整則略過。 */
export async function introduce(sql: Sql, p: NewIntroduction): Promise<void> {
  const key = deviceKey(p.device, p.spotId);
  const keepHours = p.hours === undefined;
  await sql.begin(async (tx) => {
    // 先寫介紹：這一列同時是鎖，更新和刪除同一則介紹會排隊，不會留下沒有主人的回答
    const [row] = await tx<{ id: string }[]>`insert into public.spot_introductions (spot_id, introducer_id, device_key, tip, hours, hours_on_site, hours_at, on_site, created_at, updated_at)
      values (${p.spotId}, ${p.introducerId}, ${key}, ${p.tip}, ${p.hours ? tx.json(p.hours as never) : null}, ${p.hours ? p.onSite : null}, ${p.hours ? p.now : null}, ${p.onSite}, ${p.now}, ${p.now})
      on conflict (spot_id, introducer_id) do update set device_key = excluded.device_key, tip = excluded.tip, on_site = excluded.on_site, updated_at = excluded.updated_at
        ${keepHours ? tx`` : tx`, hours = excluded.hours, hours_on_site = excluded.hours_on_site, hours_at = excluded.hours_at`}
        where spot_introductions.updated_at <= excluded.updated_at
      returning id`;
    if (!row) return;
    // 依固定順序取得鎖，兩個請求同時送出才不會互相卡住
    for (const [question, answer] of [...p.answers].sort((a, b) => a[0].localeCompare(b[0]))) {
      await saveReportIn(tx, { spotId: p.spotId, question, answer, onSite: p.onSite, deviceKey: key, introductionId: row.id, now: p.now });
    }
  });
}

export interface Viewer {
  device: string | null;
  introducer: Introducer | null;
}

/** 地點頁的介紹。人數不含介紹者本人；thanked／own 是「目前這個瀏覽器」的狀態。 */
export async function fetchIntroductions(sql: Sql, spotId: string, viewer: Viewer): Promise<Introduction[]> {
  const mine = viewer.device ? deviceKey(viewer.device, spotId) : "";
  const rows = await sql<{ id: string; nickname: string; tip: string | null; hours: Hours | null; on_site: boolean; updated_at: Date; thanks: number; thanked: boolean; own: boolean }[]>`
    select i.id, p.nickname, i.tip, i.hours, i.on_site, i.updated_at,
      (select count(*)::int from public.spot_thanks t where t.introduction_id = i.id and t.device_key <> i.device_key) as thanks,
      exists (select 1 from public.spot_thanks t where t.introduction_id = i.id and t.device_key = ${mine}) as thanked,
      (i.introducer_id = ${viewer.introducer?.id ?? null}::uuid or i.device_key = ${mine}) is true as own
    from public.spot_introductions i join public.spot_introducers p on p.id = i.introducer_id
    where i.spot_id = ${spotId} and i.hidden_at is null and p.hidden_at is null order by i.updated_at desc limit 20`;
  return rows.map((i) => ({
    id: Number(i.id), nickname: i.nickname, tip: i.tip, hours: i.hours, onSite: i.on_site, at: i.updated_at.toISOString(), thanks: i.thanks, thanked: i.thanked, own: i.own,
  }));
}

/** 介紹者自己對這個地點的介紹（給編輯表單用，不受公開清單的筆數限制） */
export async function myIntroduction(sql: Sql, introducerId: string, spotId: string): Promise<{ tip: string | null; hours: Hours | null } | null> {
  const [r] = await sql<{ tip: string | null; hours: Hours | null }[]>`select tip, hours from public.spot_introductions where introducer_id = ${introducerId} and spot_id = ${spotId}`;
  return r ? { tip: r.tip, hours: r.hours } : null;
}

export async function myIntroductions(sql: Sql, introducerId: string): Promise<MyIntroduction[]> {
  const rows = await sql<MyIntroduction[]>`
    select i.spot_id as "spotId", s.name, (s.active and s.hidden_at is null) as available, i.tip, i.hidden_at is not null as hidden,
      (select count(*)::int from public.spot_thanks t where t.introduction_id = i.id and t.device_key <> i.device_key) as thanks
    from public.spot_introductions i join public.spots s on s.id = i.spot_id where i.introducer_id = ${introducerId} order by i.updated_at desc`;
  return [...rows];
}

/* ---------- 感謝 ---------- */

export async function thank(sql: Sql, introductionId: number, viewer: { device: string; introducerId: string | null }): Promise<"ok" | "own" | "not_found"> {
  const [i] = await sql<{ spot_id: string; introducer_id: string; device_key: string }[]>`
    select i.spot_id, i.introducer_id, i.device_key from public.spot_introductions i
      join public.spot_introducers p on p.id = i.introducer_id join public.spots s on s.id = i.spot_id
    where i.id = ${introductionId} and i.hidden_at is null and p.hidden_at is null and s.active and s.hidden_at is null`;
  if (!i) return "not_found";
  const key = deviceKey(viewer.device, i.spot_id);
  if (viewer.introducerId === i.introducer_id || key === i.device_key) return "own";
  await sql`insert into public.spot_thanks (introduction_id, device_key) values (${introductionId}, ${key}) on conflict do nothing`;
  return "ok";
}

/* ---------- 刪除 ---------- */

/** 刪除對一個地點的介紹；隨介紹送出的回答與收到的感謝由外鍵一起刪除 */
export async function deleteIntroduction(sql: Sql, introducerId: string, spotId: string): Promise<boolean> {
  return (await sql`delete from public.spot_introductions where introducer_id = ${introducerId} and spot_id = ${spotId}`).count > 0;
}

/** 刪除介紹者：暱稱、介紹、收到的感謝與回答由外鍵一起刪除 */
export async function deleteIntroducer(sql: Sql, id: string): Promise<boolean> {
  return (await sql`delete from public.spot_introducers where id = ${id}`).count > 0;
}
