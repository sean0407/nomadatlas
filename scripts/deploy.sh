#!/bin/bash
# 上線：只部署已經推到 GitHub、而且線上測試全部通過的版本。
set -euo pipefail
cd "$(dirname "$0")/.."

[ -z "$(git status --porcelain)" ] || { echo "還有沒提交的修改，先提交並推送"; exit 1; }
git fetch -q origin main
commit=$(git rev-parse HEAD)
[ "$commit" = "$(git rev-parse origin/main)" ] || { echo "目前的版本和 GitHub 的 main 不同，先推送或拉取"; exit 1; }
result=$(gh run list --workflow ci.yml --commit "$commit" --limit 1 --json conclusion --jq '.[0].conclusion // "還沒有結果"')
[ "$result" = "success" ] || { echo "GitHub 線上測試還沒通過（$result）"; exit 1; }

npm run -s db -- status
npx tsx scripts/hyperdrive.ts --check

SITE_URL=$(node -p 'require("./site.json").url')
export SITE_URL
npm run build
npx wrangler deploy --message "$(git rev-parse --short HEAD)"

echo "檢查線上版本：$SITE_URL"
npx tsx scripts/check-live.ts "$SITE_URL" || { echo "新版本已經在線上，但檢查沒有通過。要退回上一版：npx wrangler rollback"; exit 1; }
