#!/bin/bash
# 第一次上線的設定。兩個登入會各開一次瀏覽器，由你本人按同意；其他步驟自動完成。
# 可以重複執行：做過的步驟會略過。不會印出任何密碼或連線字串。
set -euo pipefail
cd "$(dirname "$0")/.."

NEON="npx -y neonctl@9"

echo "1/5 登入 Neon（資料庫，免費方案）"
$NEON me >/dev/null 2>&1 || $NEON auth

echo "2/5 登入 Cloudflare（網站，免費方案）"
npx wrangler whoami --json >/dev/null 2>&1 || npx wrangler login

echo "3/5 建立資料庫，寫入地點清單"
if [ ! -f .neon ]; then
  $NEON projects create --name nomadatlas --region-id aws-ap-southeast-1 --set-context --no-secrets >/dev/null
fi
npm run -s db -- migrate
npm run -s db -- sync

echo "4/5 讓網站連得到資料庫"
npx tsx scripts/hyperdrive.ts

echo "5/5 寫入正式網址"
npx tsx scripts/site-url.ts

echo "設定完成。接下來提交 wrangler.jsonc 與 site.json，推送後等線上測試通過，再執行 npm run deploy 上線。"
