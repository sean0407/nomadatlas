# 上線與維護

## 第一次上線

需要 Neon 與 Cloudflare 帳號（免費方案即可）。

```bash
npm ci
npm run setup
```

`npm run setup` 會各開一次瀏覽器讓你登入，然後建立資料庫、寫入地點清單，並讓網站連得到資料庫。連線密碼直接由 Neon 交給 Cloudflare，不會顯示、也不會存成檔案。

把 `site.json` 的網址改成正式網址，提交並推送到 GitHub。

## 每次上線

```bash
npm run deploy
```

只會部署已經推送到 `main`、而且 GitHub 線上測試全部通過的版本；部署後自動讀回檢查。要退回上一版：

```bash
npx wrangler rollback
```

資料庫結構有變更時，先備份再套用，最後才部署：

```bash
npm run db -- backup
npm run db -- migrate
```

## 每週

```bash
npm run admin -- feedback
npm run admin -- issues
npm run admin -- introductions
npm run admin -- stats
npm run db -- backup
```

備份檔在 `backups/`，不會進 git。裡面有介紹者的暱稱與留言，請存在只有你能讀的地方，超過 30 天就刪除。

## 管理指令

| 指令 | 作用 |
|---|---|
| `invite [--count 5] [--days 14]` | 產生介紹者邀請連結，每個只能用一次 |
| `invites`、`revoke <編號>` | 查看、撤銷邀請 |
| `introductions [地點 id]` | 最近的介紹 |
| `reports <地點 id>` | 某個地點的回報 |
| `issues` | 有人回報歇業、不存在等問題的地點 |
| `hide`／`unhide` `spot`、`introduction`、`introducer`、`report`、`issue`、`list` `<對象>` | 隱藏或恢復 |
| `delete-introducer <暱稱>` | 刪除介紹者與他的全部內容，無法復原 |
| `feedback`、`feedback-done <編號>` | 查看意見、處理完刪除 |
| `stats` | 每天各動作的次數，沒有個人資料 |

用法：`npm run admin -- <指令>`。

## 更新地點清單（建議每月一次）

```bash
npm run data:import
git diff --stat data/
```

確認地點數合理後提交、推送、部署，再寫進資料庫：

```bash
npm run db -- sync
```

付費空間（`data/spaces.json`）請每三個月重新到官網查證，並更新 `checked` 日期。

## 還原資料

在 Neon 建立新的空資料庫，用 `DATABASE_URL` 指向它：

```bash
npm run db -- migrate
npm run db -- restore backups/<檔案>.json
```

只能還原到空的資料庫，不會蓋掉現有內容。Neon 免費方案另外保留最近 6 小時的變更紀錄（2026-12-23 查證），不能取代自己的備份。

## 免費方案的限制

| 服務 | 限制 | 超過時 |
|---|---|---|
| Cloudflare Workers | 每天 10 萬次 API 請求；靜態頁不限 | API 暫停到隔天；仍然可以找地方，只是看不到大家的回報 |
| Neon（2026-12-23 查證） | 1 GB 儲存空間、每月 100 CU-hours（最小規格約 400 小時）、每月 5 GB 傳輸量 | 運算或傳輸量用完，資料庫暫停到下個計費週期，結果同上；空間滿了就不能再寫入 |

「讀不到回報時仍然可以找地方」有測試保護。
