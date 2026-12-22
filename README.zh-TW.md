# NomadAtlas

**現在要去哪裡工作或開會？** 說你有多少時間、要不要視訊，NomadAtlas 直接給你台北的 3 個選擇，並說明原因。

[English](README.md)

公開測試版，目前只有台北市。免費、沒有廣告，找地方不用註冊。

## 可以做什麼

- **坐下來工作**：附近的咖啡店、圖書館或共同工作空間，依你要的條件（插座、Wi-Fi、安靜、視訊、久坐）排序。
- **工作，中間要開會**：找一個可以視訊的地方一次做完；或先在一個地方工作，再走去會議室，並算出幾點要出發；或整段時間都租會議室。
- **只要開會**：最近的、可以按小時訂的會議室，以及有人確認可以視訊的地方。

每一項條件都寫出幾個人確認、什麼時候、是不是在現場。沒有人確認，就寫沒有人確認。網站不推估價格、評價或人潮，店家也不能付錢排到前面。

## 隱私

- 找地方時，你的精確位置只在瀏覽器裡計算，不送到伺服器，也不放進網址。
- 在現場回報時，位置會送出一次，用來判斷你是不是在那裡；不儲存，也不留在記錄裡。
- 沒有追蹤程式，不連到第三方。街道圖由這個網站自己提供。

## 架構

| 部分 | 用什麼 |
|---|---|
| 頁面 | Next.js 靜態輸出，由 Cloudflare Workers 的靜態檔服務送出 |
| API | 一個小型 Cloudflare Worker（`worker/`、`src/server/`） |
| 資料庫 | Neon Postgres，經 Hyperdrive 連線；只存使用者貢獻的內容 |
| 地點 | Overture Maps（`data/places.json`），加上到業者官網逐一查證的付費空間（`data/spaces.json`） |
| 地圖 | MapLibre，OpenStreetMap 圖磚放在 `public/tiles/` |

設計成可以在 Cloudflare、Neon 與 GitHub Actions 的免費方案執行。

本機執行方式見 [README.md](README.md)，測試與貢獻見 [CONTRIBUTING.md](CONTRIBUTING.md)，上線與維護見 [docs/operations.md](docs/operations.md)。

## 授權

程式碼採用 [MIT](LICENSE)。資料與圖磚各有自己的授權，列在 [DATA-LICENSES.md](DATA-LICENSES.md)。
