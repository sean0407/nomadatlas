// 管理指令的內容（scripts/admin.ts 是命令列入口）。回傳要印出的文字，測試可直接呼叫。
import { isSpotId } from "@/spots/config";
import { nickname } from "@/spots/text";
import { createInvite, deleteIntroducer } from "./introducers";
import type { Sql } from "./store";
import { hashToken, isToken } from "./tokens";

const day = (d: Date | null) => d?.toISOString().slice(0, 16).replace("T", " ") ?? "";

function number(args: string[], flag: string, fallback: number, max: number): number {
  const i = args.indexOf(flag);
  if (i < 0) return fallback;
  const n = Number(args[i + 1]);
  if (!Number.isInteger(n) || n < 1 || n > max) throw new Error(`${flag} 要是 1 到 ${max} 的整數`);
  return n;
}

const rowId = (x: string | undefined) => {
  if (!x || !/^[1-9]\d{0,14}$/.test(x)) throw new Error("要給編號");
  return x;
};

async function setHidden(sql: Sql, what: string | undefined, target: string | undefined, hide: boolean, now: Date): Promise<number> {
  if (!target) throw new Error("要給對象");
  const at = hide ? now : null;
  const last = target.split(/[/=#]/).pop()!; // 可以直接貼地點頁或分享清單的網址
  switch (what) {
    case "spot":
      if (!isSpotId(last)) throw new Error("地點 id 格式不對");
      return (await sql`update public.spots set hidden_at = ${at} where id = ${last}`).count;
    case "introduction":
      return (await sql`update public.spot_introductions set hidden_at = ${at} where id = ${rowId(target)}`).count;
    case "report":
      return (await sql`update public.spot_reports set hidden_at = ${at} where id = ${rowId(target)}`).count;
    case "issue":
      return (await sql`update public.spot_issues set hidden_at = ${at} where id = ${rowId(target)}`).count;
    case "introducer":
      return (await sql`update public.spot_introducers set hidden_at = ${at} where nickname_key = ${nickname(target)?.key ?? ""}`).count;
    case "list":
      if (!isToken(last)) throw new Error("要給完整的分享網址");
      return (await sql`update public.spot_lists set hidden_at = ${at} where slug_hash = ${hashToken("list-link", last)}`).count;
    default:
      throw new Error("可以隱藏的是 spot、introduction、introducer、report、issue、list");
  }
}

export async function runAdmin(sql: Sql, args: string[], { site, now }: { site: string; now: Date }): Promise<string[]> {
  const [cmd, a, b] = args;
  switch (cmd) {
    case "invite": {
      const count = number(args, "--count", 1, 50);
      const days = number(args, "--days", 14, 90);
      const out = [`以下連結各只能用一次，${days} 天後到期。只顯示這一次，請直接複製給對方：`];
      // 全部成功才算數：中途失敗時不會留下沒有人知道的邀請
      await sql.begin(async (tx) => {
        for (let i = 0; i < count; i++) {
          const v = await createInvite(tx, days, now);
          out.push(`#${v.id}  ${site.replace(/\/$/, "")}/zh-tw/join#${v.code}`);
        }
      });
      return out;
    }
    case "invites": {
      const rows = await sql<{ id: string; expires_at: Date; used_at: Date | null; revoked_at: Date | null }[]>`select id, expires_at, used_at, revoked_at from public.spot_invites order by id desc limit 200`;
      return rows.length ? rows.map((r) => `#${r.id}  ${r.used_at ? `已用 ${day(r.used_at)}` : r.revoked_at ? `已撤銷 ${day(r.revoked_at)}` : r.expires_at <= now ? `已過期 ${day(r.expires_at)}` : `未用，${day(r.expires_at)} 到期`}`) : ["還沒有邀請"];
    }
    case "revoke": {
      const r = await sql`update public.spot_invites set revoked_at = ${now} where id = ${rowId(a)} and used_at is null and revoked_at is null`;
      if (!r.count) throw new Error("沒有可以撤銷的邀請（不存在、已用過或已撤銷）");
      return [`已撤銷邀請 #${a}`];
    }
    case "introductions": {
      if (a && !isSpotId(a)) throw new Error("地點 id 格式不對");
      const rows = await sql<{ id: string; spot: string; nickname: string; tip: string | null; hidden: boolean }[]>`
        select i.id, s.name as spot, p.nickname, i.tip, (i.hidden_at is not null or p.hidden_at is not null) as hidden from public.spot_introductions i
          join public.spots s on s.id = i.spot_id join public.spot_introducers p on p.id = i.introducer_id
        where ${a ? sql`i.spot_id = ${a}` : sql`true`} order by i.updated_at desc limit 100`;
      return rows.length ? rows.map((r) => `#${r.id}  ${r.spot}｜${r.nickname}｜${r.tip ?? "（沒有留言）"}${r.hidden ? "｜已隱藏" : ""}`) : ["還沒有介紹"];
    }
    case "reports": {
      if (!isSpotId(a)) throw new Error("地點 id 格式不對");
      const rows = await sql<{ id: string; question: string; answer: boolean; on_site: boolean; reported_at: Date; hidden_at: Date | null }[]>`
        select id, question, answer, on_site, reported_at, hidden_at from public.spot_reports where spot_id = ${a!} order by reported_at desc limit 200`;
      return rows.length ? rows.map((r) => `#${r.id}  ${r.question}=${r.answer ? "是" : "否"}｜${r.on_site ? "現場" : "非現場"}｜${day(r.reported_at)}${r.hidden_at ? "｜已隱藏" : ""}`) : ["還沒有回報"];
    }
    case "hide":
    case "unhide": {
      if (!(await setHidden(sql, a, b, cmd === "hide", now))) throw new Error("找不到這個對象");
      const note = cmd === "hide" && a === "introduction" ? ["隨這則介紹送出的回答也不再計算。對方仍可刪除後重新介紹；要讓他不能再發布，請用 hide introducer。"] : [];
      return [`${cmd === "hide" ? "已隱藏" : "已恢復"} ${a} ${a === "list" ? "" : b}`.trim(), ...note];
    }
    case "delete-introducer": {
      const [who] = await sql<{ id: string; nickname: string; n: number }[]>`select p.id, p.nickname, (select count(*)::int from public.spot_introductions i where i.introducer_id = p.id) as n
        from public.spot_introducers p where p.nickname_key = ${nickname(a)?.key ?? ""}`;
      if (!who) throw new Error("找不到這個暱稱");
      // 暱稱刪除後可以被別人使用，所以要給這次看到的編號，才不會刪到後來同名的人
      if (args[2] !== "--id" || args[3] !== who.id) return [`會永久刪除「${who.nickname}」與 ${who.n} 則介紹、相關回答與感謝，無法復原。確定的話執行：delete-introducer ${who.nickname} --id ${who.id}`];
      if (!(await deleteIntroducer(sql, who.id))) throw new Error("已經被刪除了");
      return [`已刪除「${who.nickname}」與 ${who.n} 則介紹`];
    }
    case "issues": {
      const rows = await sql<{ id: string; spot_id: string; spot: string; kind: string; on_site: boolean; reported_at: Date; hidden_at: Date | null }[]>`
        select i.id, i.spot_id, s.name as spot, i.kind, i.on_site, i.reported_at, i.hidden_at from public.spot_issues i join public.spots s on s.id = i.spot_id order by i.reported_at desc limit 200`;
      const label: Record<string, string> = { closed: "歇業", wrong_place: "位置或資料不對", not_allowed: "不能在這裡工作" };
      return rows.length ? rows.map((r) => `#${r.id}  ${r.spot}（${r.spot_id}）｜${label[r.kind] ?? r.kind}｜${r.on_site ? "現場" : "非現場"}｜${day(r.reported_at)}${r.hidden_at ? "｜已隱藏" : ""}`) : ["還沒有人回報問題"];
    }
    case "feedback": {
      const rows = await sql<{ id: string; kind: string; message: string; created_at: Date }[]>`select id, kind, message, created_at from public.feedback order by id desc limit 100`;
      // 內容是外部的人寫的：換行與控制字元換掉，避免弄亂終端機
      return rows.length ? rows.map((r) => `#${r.id}  ${day(r.created_at)}｜${r.kind}｜${r.message.replace(/\p{Cc}+/gu, " / ")}`) : ["沒有意見"];
    }
    case "feedback-done": {
      if (!(await sql`delete from public.feedback where id = ${rowId(a)}`).count) throw new Error("找不到這則意見");
      return [`已處理並刪除意見 #${a}`];
    }
    case "stats": {
      const days = number(args, "--days", 14, 365);
      const since = new Date(now.getTime() + 8 * 3_600_000 - (days - 1) * 86_400_000).toISOString().slice(0, 10);
      const counts = await sql<{ name: string; n: number }[]>`select name, sum(n)::int as n from public.daily_counts where day >= ${since} group by name order by n desc, name`;
      const [t] = await sql<{ spots: number; reported: number; reports: number; introducers: number; introductions: number; lists: number; feedback: number }[]>`select
        (select count(*)::int from public.spots where active) as spots, (select count(distinct spot_id)::int from public.spot_reports where on_site and hidden_at is null) as reported,
        (select count(*)::int from public.spot_reports) as reports, (select count(*)::int from public.spot_introducers) as introducers, (select count(*)::int from public.spot_introductions) as introductions,
        (select count(*)::int from public.spot_lists) as lists, (select count(*)::int from public.feedback) as feedback`;
      return [
        `地點 ${t!.spots}｜有現場回報的地點 ${t!.reported}｜回答 ${t!.reports}｜介紹者 ${t!.introducers}｜介紹 ${t!.introductions}｜分享清單 ${t!.lists}｜未處理意見 ${t!.feedback}`,
        `最近 ${days} 天的使用次數（只有次數，不代表人數）：`, ...(counts.length ? counts.map((c) => `  ${c.name}  ${c.n}`) : ["  還沒有"]),
      ];
    }
    default:
      throw new Error("指令：invite、invites、revoke、introductions、reports、issues、hide、unhide、delete-introducer、feedback、feedback-done、stats（說明見 docs/operations.md）");
  }
}
