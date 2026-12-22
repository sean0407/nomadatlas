// 找地方工作：所有規則的唯一設定。排序、可信度與說明頁都讀這一份。

export const QUESTIONS = ["outlets", "wifi", "quiet", "calls", "long_stay"] as const;
export type Question = (typeof QUESTIONS)[number];
export const isQuestion = (x: unknown): x is Question => typeof x === "string" && (QUESTIONS as readonly string[]).includes(x);

export const CATEGORIES = ["cafe", "library", "coworking", "room"] as const;
export type Category = (typeof CATEGORIES)[number];

/** 打算待多久（分鐘） */
export const STAYS = [60, 120, 240] as const;
export type Stay = (typeof STAYS)[number];
export const DEFAULT_STAY: Stay = 120;

export const RULES = {
  /** 離地點多近算「在現場」（公尺，含） */
  onSiteMeters: 150,
  /** 定位精確度比這個差就不算在現場（公尺，含） */
  maxAccuracyMeters: 150,
  /** 超過幾天沒有新的現場確認就標「資料較舊」（剛好這個天數還不算舊） */
  staleDays: 90,
  /** 同一裝置同一題在這段時間內重答，直接取代、不多算一次 */
  repeatHours: 24,
  /** 一次推薦幾個 */
  picks: 3,
  /** 搜尋範圍（公尺，直線距離）：同一範圍內先比條件，再比距離；範圍內的都排完，才輪到更遠的 */
  searchRadii: [2500, 6000],
  /** 直線距離換算步行距離的倍數與步行速度（估算） */
  walkDetour: 1.3,
  walkMetersPerMinute: 80,
  /** 距離差在這個範圍內視為一樣近，改比誰的確認比較新（公尺） */
  distanceBucketMeters: 200,
  /** 到會議室之前多留幾分鐘 */
  meetingBufferMinutes: 10,
  /** 離開會剩不到這個分鐘數，就不建議先去別的地方工作 */
  splitMinMinutes: 45,
  /** 會議室離工作地點最遠多遠才建議走過去（公尺，直線） */
  splitMaxMeters: 1500,
  /** 幾個不同的人在現場回報同一個問題，就把地點排到最後 */
  issueDemote: 2,
  /** 待超過這個分鐘數，就把「可以久坐」加進條件 */
  longStayMinutes: 240,
} as const;

/** 台北市 12 個行政區；郵遞區號前三碼用來判斷地址屬於哪一區 */
export const DISTRICTS = [
  { id: "zhongzheng", zh: "中正區", en: "Zhongzheng", postcode: "100" },
  { id: "datong", zh: "大同區", en: "Datong", postcode: "103" },
  { id: "zhongshan", zh: "中山區", en: "Zhongshan", postcode: "104" },
  { id: "songshan", zh: "松山區", en: "Songshan", postcode: "105" },
  { id: "daan", zh: "大安區", en: "Da’an", postcode: "106" },
  { id: "wanhua", zh: "萬華區", en: "Wanhua", postcode: "108" },
  { id: "xinyi", zh: "信義區", en: "Xinyi", postcode: "110" },
  { id: "shilin", zh: "士林區", en: "Shilin", postcode: "111" },
  { id: "beitou", zh: "北投區", en: "Beitou", postcode: "112" },
  { id: "neihu", zh: "內湖區", en: "Neihu", postcode: "114" },
  { id: "nangang", zh: "南港區", en: "Nangang", postcode: "115" },
  { id: "wenshan", zh: "文山區", en: "Wenshan", postcode: "116" },
] as const;
export type DistrictId = (typeof DISTRICTS)[number]["id"];

export const TIMEZONE = "Asia/Taipei";
/** 下載範圍（西、南、東、北） */
export const TAIPEI_BBOX = "121.45,24.96,121.67,25.21";

/** Overture 的地點 id（UUID 格式，小寫） */
export const isSpotId = (x: unknown): x is string => typeof x === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(x);

export const districtName = (id: DistrictId, zh: boolean): string => {
  const d = DISTRICTS.find((x) => x.id === id)!;
  return zh ? d.zh : d.en;
};

/** 要做什麼：work 坐下來工作；mix 工作，中間要視訊或開會；meet 只要視訊或開會 */
export const MODES = ["work", "mix", "meet"] as const;
export type Mode = (typeof MODES)[number];

/** 使用者可以回報的問題 */
export const ISSUES = ["closed", "wrong_place", "not_allowed"] as const;
export type Issue = (typeof ISSUES)[number];
export const isIssue = (x: unknown): x is Issue => typeof x === "string" && (ISSUES as readonly string[]).includes(x);
