// 檢查元件與頁面裡有沒有寫死的介面文字（規格 14）。所有文案都要放在 src/i18n/en.ts 與 zh-tw.ts。
// 用法：npx tsx scripts/check-copy.ts [檔案或資料夾…]；預設檢查 src/app 與 src/components。有問題時結束碼 1。
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

/** 允許出現在 JSX 的非文案：單位、符號、資料格式 */
const ALLOWED = /^(?:PM2\.5|°C|°|mm|µg\/m³|Mbps|ms|km|h|%|×|NT\$|US\$|\(|\)|[·,:;\/–—\-+…|]|\d+)$/;
/** 要檢查的屬性（使用者看得到或螢幕閱讀器會念的） */
const TEXT_ATTRS = new Set(["aria-label", "title", "placeholder", "alt", "label", "aria-description"]);
const WORDY = /[A-Za-z]{2,}|[㐀-鿿]/;

export interface CopyIssue {
  file: string;
  line: number;
  text: string;
}

function isOnlyAllowed(text: string): boolean {
  const tokens = text.split(/\s+/).filter(Boolean);
  return tokens.map((t) => t.replace(/^[([]+|[)\],.:;]+$/g, "")).every((t) => !t || ALLOWED.test(t) || !WORDY.test(t));
}

export function checkSource(file: string, source: string): CopyIssue[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const issues: CopyIssue[] = [];
  const report = (node: ts.Node, text: string) => {
    const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
    issues.push({ file, line: line + 1, text: text.trim().slice(0, 80) });
  };
  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node)) {
      const text = node.getText(sf).replace(/\s+/g, " ").trim();
      if (text && WORDY.test(text) && !isOnlyAllowed(text)) report(node, text);
    } else if (ts.isJsxAttribute(node) && node.initializer) {
      const name = node.name.getText(sf);
      const init = node.initializer;
      const lit = ts.isStringLiteral(init) ? init
        : ts.isJsxExpression(init) && init.expression && (ts.isStringLiteral(init.expression) || ts.isNoSubstitutionTemplateLiteral(init.expression)) ? init.expression
        : null;
      if (TEXT_ATTRS.has(name) && lit && WORDY.test(lit.text) && !isOnlyAllowed(lit.text)) report(node, `${name}="${lit.text}"`);
    } else if (ts.isJsxExpression(node) && node.expression && ts.isStringLiteral(node.expression) && node.parent && (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent))) {
      // {"寫死的字"} 夾在標籤之間
      const text = node.expression.text;
      if (WORDY.test(text) && !isOnlyAllowed(text)) report(node, text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return issues;
}

function walk(p: string): string[] {
  const st = statSync(p);
  if (st.isFile()) return p.endsWith(".tsx") ? [p] : [];
  return readdirSync(p).flatMap((f) => walk(path.join(p, f)));
}

export function checkPaths(paths: string[]): CopyIssue[] {
  return paths.flatMap(walk).flatMap((f) => checkSource(f, readFileSync(f, "utf8")));
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename ?? "");
if (isMain) {
  const targets = process.argv.slice(2);
  const issues = checkPaths(targets.length ? targets : ["src/app", "src/components"]);
  for (const i of issues) console.log(`${i.file}:${i.line}  ${i.text}`);
  console.log(issues.length ? `寫死的文案：${issues.length} 處` : "沒有寫死的文案");
  process.exit(issues.length ? 1 : 0);
}
