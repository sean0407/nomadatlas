// 所有 API。輸入是標準的 Request，輸出是標準的 Response，和執行環境無關（正式環境是 Cloudflare Worker）。
import { isIssue, isQuestion, isSpotId, QUESTIONS, type Question } from "@/spots/config";
import { parseHours } from "@/spots/hours";
import { MAX_LIST, MAX_TIP, MAX_TITLE } from "@/spots/limits";
import { isOnSite, parsePosition } from "@/spots/onsite";
import { packLive } from "@/spots/payload";
import { nickname, shortText } from "@/spots/text";
import type { SpotLive } from "@/spots/types";
import { count, FEEDBACK_KINDS, feedbackText, isCounted, saveFeedback, type FeedbackKind } from "./feedback";
import { cookie, device, DEVICE_COOKIE, errorCode, fail, INTRODUCER_COOKIE, ok, readBody, readCookie, sameOrigin, type Context, type Limit } from "./http";
import { deleteIntroducer, deleteIntroduction, fetchIntroductions, findIntroducer, introduce, join, myIntroduction, myIntroductions, thank } from "./introducers";
import { createList, deleteList, fetchList } from "./lists";
import { deleteAnswers, hasAnswered, saveIssue, saveReports } from "./reports";
import { fetchLive, fetchSpotLive, findSpot } from "./store";
import { deviceKey } from "./tokens";

interface Call extends Context {
  req: Request;
  url: URL;
  params: string[];
  body: Record<string, unknown>;
}
interface Route {
  method: "GET" | "POST" | "DELETE";
  path: RegExp;
  limit: Limit;
  /** 要不要讀 JSON 內容 */
  body?: boolean;
  run: (c: Call) => Promise<Response>;
}

const ID = "([0-9a-f-]{36})";
const TOKEN = "([\\w-]{43})";
const at = (p: string) => new RegExp(`^/api${p}$`);

/** 大家的回報：同一個執行個體在短時間內共用一份，免費資料庫才撐得住。自己剛寫入時帶 ?fresh=1 */
const LIVE_SECONDS = 60;
let live: { at: number; body: string } | null = null;
export const forgetLive = () => { live = null; };

function parseAnswers(x: unknown): [Question, boolean][] | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const out = Object.entries(x);
  return out.length && out.length <= QUESTIONS.length && out.every((e): e is [Question, boolean] => isQuestion(e[0]) && typeof e[1] === "boolean") ? out : null;
}

const viewer = async (c: Call) => ({ device: readCookie(c.req, DEVICE_COOKIE), introducer: await findIntroducer(c.sql(), readCookie(c.req, INTRODUCER_COOKIE)) });

const ROUTES: Route[] = [
  {
    method: "GET", path: at("/health"), limit: "read",
    // 不碰資料庫：監控每分鐘來問，也不會讓免費資料庫一直醒著
    run: async () => ok({ ok: true }),
  },
  {
    method: "GET", path: at("/spots"), limit: "read",
    async run(c) {
      const t = c.now.getTime();
      // 剛寫入的人要馬上看到結果。這會重新查詢全站，所以和寫入共用比較低的次數上限；超過就給一般的版本
      const fresh = c.url.searchParams.get("fresh") === "1" && !(await c.limited("fresh"));
      if (!live || t - live.at > LIVE_SECONDS * 1000 || fresh) {
        const { rows, hidden } = await fetchLive(c.sql(), c.now);
        live = { at: t, body: JSON.stringify(packLive(rows, hidden)) };
      }
      return new Response(live.body, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
    },
  },
  {
    method: "GET", path: at(`/spots/${ID}`), limit: "read",
    async run(c) {
      const id = c.params[0]!;
      if (!isSpotId(id)) return fail(404, "not_found");
      const [spot, v] = await Promise.all([fetchSpotLive(c.sql(), id, c.now), viewer(c)]);
      if (!spot) return fail(404, "not_found");
      const writer = v.introducer && !v.introducer.hidden ? v.introducer : null;
      const [introductions, mine, answered] = await Promise.all([
        fetchIntroductions(c.sql(), id, v), writer ? myIntroduction(c.sql(), writer.id, id) : null, v.device ? hasAnswered(c.sql(), deviceKey(v.device, id)) : false,
      ]);
      return ok({ ...spot, answered, introductions, me: writer ? { nickname: writer.nickname, mine } : null } satisfies SpotLive);
    },
  },
  {
    method: "POST", path: at(`/spots/${ID}/reports`), limit: "write", body: true,
    async run(c) {
      const id = c.params[0]!;
      const answers = parseAnswers(c.body.answers);
      const position = parsePosition(c.body.position);
      if (!isSpotId(id) || !answers || position === undefined) return fail(400, "bad_input");
      const spot = await findSpot(c.sql(), id);
      if (!spot) return fail(404, "not_found");
      const d = device(c.req);
      const onSite = isOnSite(spot, position);
      await saveReports(c.sql(), { spotId: id, answers, onSite, deviceKey: deviceKey(d.token, id), now: c.now });
      return ok({ onSite }, [d.setCookie]);
    },
  },
  {
    method: "DELETE", path: at(`/spots/${ID}/reports`), limit: "write",
    async run(c) {
      const token = readCookie(c.req, DEVICE_COOKIE);
      if (!token || !isSpotId(c.params[0])) return fail(404, "not_found");
      await deleteAnswers(c.sql(), deviceKey(token, c.params[0]));
      return ok({});
    },
  },
  {
    method: "POST", path: at(`/spots/${ID}/issues`), limit: "write", body: true,
    async run(c) {
      const id = c.params[0]!;
      const position = parsePosition(c.body.position);
      if (!isSpotId(id) || !isIssue(c.body.kind) || position === undefined) return fail(400, "bad_input");
      const spot = await findSpot(c.sql(), id);
      if (!spot) return fail(404, "not_found");
      const d = device(c.req);
      const onSite = isOnSite(spot, position);
      await saveIssue(c.sql(), { spotId: id, kind: c.body.kind, onSite, deviceKey: deviceKey(d.token, id), now: c.now });
      return ok({ onSite }, [d.setCookie]);
    },
  },
  {
    method: "POST", path: at(`/spots/${ID}/introduction`), limit: "write", body: true,
    async run(c) {
      const id = c.params[0]!;
      const answers = parseAnswers(c.body.answers);
      const position = parsePosition(c.body.position);
      if (!isSpotId(id) || position === undefined) return fail(400, "bad_input");
      if (!answers) return fail(400, "need_one");
      const tip = c.body.tip === undefined || c.body.tip === null || c.body.tip === "" ? null : shortText(c.body.tip, MAX_TIP);
      if (tip === null && ![undefined, null, ""].includes(c.body.tip as string)) return fail(400, "bad_tip");
      const hours = "hours" in c.body ? parseHours(c.body.hours) : undefined;
      if ("hours" in c.body && hours === undefined) return fail(400, "bad_hours");
      const who = await findIntroducer(c.sql(), readCookie(c.req, INTRODUCER_COOKIE));
      if (!who || who.hidden) return fail(403, "not_introducer");
      const spot = await findSpot(c.sql(), id);
      if (!spot) return fail(404, "not_found");
      const d = device(c.req);
      const onSite = isOnSite(spot, position);
      await introduce(c.sql(), { spotId: id, introducerId: who.id, device: d.token, answers, tip, hours, onSite, now: c.now });
      return ok({ onSite }, [d.setCookie]);
    },
  },
  {
    method: "DELETE", path: at(`/spots/${ID}/introduction`), limit: "write",
    async run(c) {
      const who = await findIntroducer(c.sql(), readCookie(c.req, INTRODUCER_COOKIE));
      if (!who) return fail(403, "not_introducer");
      return isSpotId(c.params[0]) && (await deleteIntroduction(c.sql(), who.id, c.params[0])) ? ok({}) : fail(404, "not_found");
    },
  },
  {
    method: "POST", path: at("/thanks/([1-9]\\d{0,14})"), limit: "write",
    async run(c) {
      const d = device(c.req);
      const who = await findIntroducer(c.sql(), readCookie(c.req, INTRODUCER_COOKIE));
      const r = await thank(c.sql(), Number(c.params[0]), { device: d.token, introducerId: who?.id ?? null });
      return r === "ok" ? ok({}, [d.setCookie]) : fail(r === "own" ? 409 : 404, r);
    },
  },
  {
    method: "POST", path: at("/lists"), limit: "write", body: true,
    async run(c) {
      const title = shortText(c.body.title, MAX_TITLE);
      if (!title) return fail(400, "bad_title");
      const raw = c.body.spotIds;
      if (!Array.isArray(raw) || !raw.length || raw.length > MAX_LIST || !raw.every(isSpotId)) return fail(400, "bad_input");
      const d = device(c.req);
      const list = await createList(c.sql(), { title, spotIds: [...new Set(raw)], owner: d.token });
      return list ? ok(list, [d.setCookie], 201) : fail(400, "bad_input");
    },
  },
  {
    method: "GET", path: at(`/lists/${TOKEN}`), limit: "read",
    async run(c) {
      const list = await fetchList(c.sql(), c.params[0]!);
      return list ? ok(list) : fail(404, "not_found");
    },
  },
  {
    method: "DELETE", path: at(`/lists/${TOKEN}`), limit: "write",
    async run(c) {
      const r = await deleteList(c.sql(), c.params[0]!, readCookie(c.req, DEVICE_COOKIE));
      return r === "deleted" ? ok({}) : fail(r === "not_owner" ? 403 : 404, r);
    },
  },
  {
    method: "POST", path: at("/join"), limit: "join", body: true,
    async run(c) {
      const name = nickname(c.body.nickname);
      if (!name) return fail(400, "bad_name");
      // 已經有身分的瀏覽器再用一個邀請，會蓋掉原本的身分、再也刪不掉舊的介紹
      if (await findIntroducer(c.sql(), readCookie(c.req, INTRODUCER_COOKIE))) return fail(409, "already");
      const r = await join(c.sql(), { code: c.body.code, nickname: name, now: c.now });
      return typeof r === "string" ? fail(r === "taken" ? 409 : 400, r) : ok({}, [cookie(c.req, INTRODUCER_COOKIE, r.token)], 201);
    },
  },
  {
    method: "GET", path: at("/me"), limit: "read",
    async run(c) {
      const who = await findIntroducer(c.sql(), readCookie(c.req, INTRODUCER_COOKIE));
      return ok({ me: who ? { nickname: who.nickname, hidden: who.hidden, list: await myIntroductions(c.sql(), who.id) } : null });
    },
  },
  {
    method: "DELETE", path: at("/me"), limit: "write",
    async run(c) {
      const who = await findIntroducer(c.sql(), readCookie(c.req, INTRODUCER_COOKIE));
      if (!who) return fail(403, "not_introducer");
      await deleteIntroducer(c.sql(), who.id);
      return ok({}, [cookie(c.req, INTRODUCER_COOKIE, "", 0)]);
    },
  },
  {
    method: "POST", path: at("/feedback"), limit: "write", body: true,
    async run(c) {
      const message = feedbackText(c.body.message);
      if (!message || !(FEEDBACK_KINDS as readonly unknown[]).includes(c.body.kind)) return fail(400, "bad_input");
      return (await saveFeedback(c.sql(), { kind: c.body.kind as FeedbackKind, message, now: c.now })) ? ok({}, [], 201) : fail(429, "limited");
    },
  },
  {
    method: "POST", path: at("/count"), limit: "count", body: true,
    async run(c) {
      if (!isCounted(c.body.name)) return fail(400, "bad_input");
      await count(c.sql(), c.body.name, c.now);
      return ok({});
    },
  },
];

export async function handleApi(req: Request, context: Context): Promise<Response> {
  const url = new URL(req.url);
  const matches = ROUTES.map((r) => ({ r, m: r.path.exec(url.pathname) })).filter((x) => x.m);
  if (!matches.length) return fail(404, "not_found");
  const hit = matches.find((x) => x.r.method === req.method);
  if (!hit) return fail(405, "method");
  const { r } = hit;
  const writes = r.method !== "GET";
  if (writes && !sameOrigin(req)) return fail(403, "cross_site");
  try {
    if (await context.limited(r.limit)) return fail(429, "limited");
    const body = r.body ? await readBody(req) : {};
    if (body instanceof Response) return body;
    const res = await r.run({ ...context, req, url, params: hit.m!.slice(1), body });
    if (writes && res.ok && r.limit !== "count") forgetLive();
    return res;
  } catch (e) {
    console.error(`[api] ${r.method} ${r.path.source} failed: ${errorCode(e)}`);
    return fail(writes ? 500 : 503, "server");
  }
}
