// 分享清單：連結代號與建立者都只存雜湊值。
import type { Category, DistrictId } from "@/spots/config";
import type { Sql } from "./store";
import { hashToken, isToken, newToken } from "./tokens";

export async function createList(sql: Sql, p: { title: string; spotIds: string[]; owner: string }): Promise<{ slug: string; count: number } | null> {
  const slug = newToken();
  return sql.begin(async (tx) => {
    const found = await tx<{ id: string }[]>`select id from public.spots where id in ${tx(p.spotIds)} and active and hidden_at is null`;
    const have = new Set(found.map((r) => r.id));
    const ids = p.spotIds.filter((id) => have.has(id));
    if (!ids.length) return null;
    const [list] = await tx<{ id: string }[]>`insert into public.spot_lists (slug_hash, owner_hash, title)
      values (${hashToken("list-link", slug)}, ${hashToken("list-owner", p.owner, slug)}, ${p.title}) returning id`;
    await tx`insert into public.spot_list_items ${tx(ids.map((id, i) => ({ list_id: list!.id, spot_id: id, position: i })))}`;
    return { slug, count: ids.length };
  }) as Promise<{ slug: string; count: number } | null>;
}

export interface SharedList {
  title: string;
  spots: { id: string; name: string; category: Category; district: DistrictId }[];
}

export async function fetchList(sql: Sql, slug: string): Promise<SharedList | null> {
  if (!isToken(slug)) return null;
  const [list] = await sql<{ id: string; title: string }[]>`select id, title from public.spot_lists where slug_hash = ${hashToken("list-link", slug)} and hidden_at is null`;
  if (!list) return null;
  const spots = await sql<SharedList["spots"]>`select s.id, s.name, s.category, s.district from public.spot_list_items i join public.spots s on s.id = i.spot_id
    where i.list_id = ${list.id} and s.active and s.hidden_at is null order by i.position`;
  return { title: list.title, spots: [...spots] };
}

/** 只有建立的裝置能刪除 */
export async function deleteList(sql: Sql, slug: string, owner: string | null): Promise<"deleted" | "not_owner" | "not_found"> {
  if (!isToken(slug)) return "not_found";
  const [list] = await sql<{ id: string; owner_hash: string }[]>`select id, owner_hash from public.spot_lists where slug_hash = ${hashToken("list-link", slug)}`;
  if (!list) return "not_found";
  if (!owner || list.owner_hash !== hashToken("list-owner", owner, slug)) return "not_owner";
  await sql`delete from public.spot_lists where id = ${list.id}`;
  return "deleted";
}
