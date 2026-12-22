// 把 data/places.json 寫進資料庫。用 Overture 的 id 當主鍵，重跑不會重複；清單裡不見的地點停用但不刪除。
import type { PlacesFile } from "@/spots/places";
import type { Sql } from "./store";

export interface SyncResult {
  spots: number;
  inserted: number;
  updated: number;
  deactivated: number;
}

export async function syncPlaces(sql: Sql, f: Pick<PlacesFile, "release" | "places">, { allowShrink = false } = {}): Promise<SyncResult> {
  if (!f.places.length) throw new Error("清單是空的，資料庫維持原狀");
  return (await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext('spot_syncs'))`;
    const [{ n: active }] = await tx<[{ n: number }]>`select count(*)::int as n from public.spots where active`;
    if (!allowShrink && f.places.length * 2 <= active) throw new Error(`這次只有 ${f.places.length} 個地點，目前有 ${active} 個，資料庫維持原狀（確定要寫入時加 --allow-shrink）`);
    let inserted = 0;
    let updated = 0;
    for (let i = 0; i < f.places.length; i += 500) {
      const rows = f.places.slice(i, i + 500).map(({ id, name, category, district, lat, lon }) => ({ id, name, category, district, lat, lon }));
      // 內容沒變的列不更新；xmax = 0 代表是新增
      const r = await tx<{ is_new: boolean }[]>`
        insert into public.spots (id, name, category, district, lat, lon)
        select x.id, x.name, x.category, x.district, x.lat, x.lon
        from jsonb_to_recordset(${tx.json(rows)}) as x(id uuid, name text, category text, district text, lat double precision, lon double precision)
        on conflict (id) do update set name = excluded.name, category = excluded.category, district = excluded.district, lat = excluded.lat, lon = excluded.lon, active = true, updated_at = now()
        where (spots.name, spots.category, spots.district, spots.lat, spots.lon, spots.active) is distinct from (excluded.name, excluded.category, excluded.district, excluded.lat, excluded.lon, true)
        returning (xmax = 0) as is_new`;
      for (const x of r) if (x.is_new) inserted++; else updated++;
    }
    const gone = await tx`update public.spots set active = false, updated_at = now() where active
      and id not in (select value::uuid from jsonb_array_elements_text(${tx.json(f.places.map((s) => s.id))}))`;
    const r: SyncResult = { spots: f.places.length, inserted, updated, deactivated: gone.count };
    await tx`insert into public.spot_syncs ${tx({ release: f.release, ...r })}`;
    return r;
  })) as SyncResult;
}
