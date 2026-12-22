-- 回復 0001_init.sql。會刪掉所有使用者留下的內容，執行前先備份（docs/operations.md）。
drop table if exists public.daily_counts, public.feedback, public.spot_list_items, public.spot_lists, public.spot_thanks, public.spot_issues,
  public.spot_reports, public.spot_introductions, public.spot_invites, public.spot_introducers, public.spot_syncs, public.spots;
