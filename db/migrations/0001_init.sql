-- NomadAtlas 初始結構。讀寫一律經過 Worker；這裡沒有任何欄位存使用者的座標、IP、email 或姓名。
-- spots 的座標是店家的公開位置。地點清單的正本是 data/places.json，由 `npm run db -- sync` 寫進來。

create table public.spots (
  id         uuid primary key,                 -- Overture 的 id
  name       text not null check (length(name) between 1 and 200),
  category   text not null check (category in ('cafe','library','coworking','room')),
  district   text not null,
  lat        double precision not null,
  lon        double precision not null,
  active     boolean not null default true,    -- 新版資料裡不見的地點停用，不刪除（保留大家的回報）
  hidden_at  timestamptz,                      -- 管理者隱藏
  updated_at timestamptz not null default now()
);

create table public.spot_syncs (
  id          bigserial primary key,
  release     text not null,                   -- Overture 版本，例如 2026-12-16.0
  spots       integer not null,
  inserted    integer not null,
  updated     integer not null,
  deactivated integer not null,
  synced_at   timestamptz not null default now()
);

create table public.spot_introducers (
  id           uuid primary key default gen_random_uuid(),
  nickname     text not null check (length(nickname) between 1 and 20),
  nickname_key text not null unique,           -- 正規化後的暱稱，避免用大小寫或全形冒名
  session_hash text not null unique,           -- 登入權杖的 SHA-256；原值只在介紹者的 cookie
  created_at   timestamptz not null default now(),
  hidden_at    timestamptz
);

create table public.spot_invites (
  id         bigserial primary key,
  code_hash  text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at    timestamptz,
  revoked_at timestamptz
);

create table public.spot_introductions (
  id            bigserial primary key,
  spot_id       uuid not null references public.spots(id) on delete cascade,
  introducer_id uuid not null references public.spot_introducers(id) on delete cascade,
  device_key    text not null,
  tip           text check (length(tip) <= 60),
  -- 營業時間有自己的確認時間與現場狀態：只更新別的內容時，舊的營業時間不會變成「今天在現場確認」
  hours         jsonb,
  hours_on_site boolean,
  hours_at      timestamptz,
  on_site       boolean not null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  hidden_at     timestamptz,
  unique (spot_id, introducer_id),
  check (hours is null or (hours_on_site is not null and hours_at is not null))
);
create index spot_introductions_introducer_idx on public.spot_introductions (introducer_id);

-- 同一裝置對同一地點同一題，24 小時內只留一列（新的取代舊的）；計算人數時同一裝置永遠只算一個人。
-- device_key 是「裝置權杖＋地點」的 SHA-256：同一裝置在不同地點的值不同，從資料庫看不出一個人去過哪些地方。
create table public.spot_reports (
  id              bigserial primary key,
  spot_id         uuid not null references public.spots(id) on delete cascade,
  question        text not null check (question in ('wifi','outlets','quiet','calls','long_stay')),
  answer          boolean not null,
  on_site         boolean not null,
  device_key      text not null,
  introduction_id bigint references public.spot_introductions(id) on delete cascade,  -- 隨介紹送出的回答；介紹隱藏或刪除時一起消失
  reported_at     timestamptz not null default now(),
  hidden_at       timestamptz
);
create index spot_reports_spot_idx on public.spot_reports (spot_id, question, device_key, reported_at desc);
create index spot_reports_introduction_idx on public.spot_reports (introduction_id);

-- 地點本身的問題：歇業、位置不對、不能工作。同一裝置對同一地點同一種問題只有一列。
create table public.spot_issues (
  id          bigserial primary key,
  spot_id     uuid not null references public.spots(id) on delete cascade,
  kind        text not null check (kind in ('closed','wrong_place','not_allowed')),
  on_site     boolean not null,
  device_key  text not null,
  reported_at timestamptz not null default now(),
  hidden_at   timestamptz,
  unique (spot_id, kind, device_key)
);

-- 「因為這個介紹去了」：同一裝置對同一則介紹只算一次
create table public.spot_thanks (
  introduction_id bigint not null references public.spot_introductions(id) on delete cascade,
  device_key      text not null,
  thanked_on      date not null default current_date,
  primary key (introduction_id, device_key)
);

create table public.spot_lists (
  id         uuid primary key default gen_random_uuid(),
  slug_hash  text not null unique,
  owner_hash text not null,                    -- 「裝置權杖＋這份清單的代號」的雜湊；同一裝置的不同清單值不同，彼此連不起來
  title      text not null check (length(title) between 1 and 40),
  created_at timestamptz not null default now(),
  hidden_at  timestamptz
);

create table public.spot_list_items (
  list_id  uuid not null references public.spot_lists(id) on delete cascade,
  spot_id  uuid not null references public.spots(id) on delete cascade,
  position integer not null,
  primary key (list_id, spot_id)
);

-- 意見回饋：只有文字，不收 email 或姓名
create table public.feedback (
  id         bigserial primary key,
  kind       text not null check (kind in ('problem','idea','space','privacy')),
  message    text not null check (length(message) between 1 and 500),
  created_at timestamptz not null default now()
);

-- 每日使用次數：只有「哪一天、哪個動作、幾次」，沒有任何識別資訊
create table public.daily_counts (
  day  date not null,
  name text not null,
  n    integer not null default 0,
  primary key (day, name)
);

-- 有些 Postgres 服務會自動把 public 開放給前台角色；一律關掉，也打開列層級安全（擁有者不受影響）
do $$
declare t text; r text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename in
    ('spots','spot_syncs','spot_introducers','spot_invites','spot_introductions','spot_reports','spot_issues','spot_thanks','spot_lists','spot_list_items','feedback','daily_counts') loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public', t);
    for r in select rolname from pg_roles where rolname in ('anon','authenticated') loop
      execute format('revoke all on table public.%I from %I', t, r);
    end loop;
  end loop;
end $$;
