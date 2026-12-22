// 權杖：原值只放在使用者自己的 cookie 或連結裡，資料庫只存 SHA-256。
import { createHash, randomBytes } from "node:crypto";

/** 256 位元亂數（43 個字元） */
export const newToken = () => randomBytes(32).toString("base64url");
export const isToken = (x: unknown): x is string => typeof x === "string" && /^[A-Za-z0-9_-]{43}$/.test(x);

type Purpose = "device" | "list-owner" | "list-link" | "introducer" | "invite";
/** 用途寫進雜湊，同一個權杖在不同用途下的雜湊值不同，彼此對不起來 */
export const hashToken = (purpose: Purpose, token: string, scope = "") => createHash("sha256").update(`${purpose}\n${token}\n${scope}`).digest("hex");

/** 裝置在某個地點的代號：同一裝置在不同地點的值不同，從資料庫看不出一個人去過哪些地方 */
export const deviceKey = (device: string, spotId: string) => hashToken("device", device, spotId);
