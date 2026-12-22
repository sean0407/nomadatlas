import type { Category, DistrictId, Issue } from "./config";
import type { Hours } from "./hours";
import type { Operator } from "./places";
import type { Facts } from "./trust";

/** 有幾個不同的人在現場回報了什麼問題，以及最近一次的時間 */
export interface IssueReport {
  kind: Issue;
  n: number;
  last: string;
}

/** 付費空間的資訊（人工查證，見 data/spaces.json） */
export interface Paid {
  operator: string;
  room: boolean;
  seat: boolean;
  /** 官網寫明的可預訂時段 */
  hours: Hours | null;
}

/** 使用者回報累積出來的部分，從 API 讀取 */
export interface Live {
  facts: Facts;
  hours: Hours | null;
  /** 營業時間是介紹者填的：是不是在現場填、什麼時候填 */
  hoursFrom: { onSite: boolean; at: string } | null;
  /** 有沒有人介紹過 */
  introduced: boolean;
  issues: IssueReport[];
}

export const NO_LIVE: Live = { facts: {}, hours: null, hoursFrom: null, introduced: false, issues: [] };

/** 找地方用的精簡資料（整份送到瀏覽器，在使用者的裝置上排序） */
export interface SpotLite extends Live {
  id: string;
  name: string;
  nameEn?: string;
  category: Category;
  district: DistrictId;
  lat: number;
  lon: number;
  paid: Paid | null;
}

export interface Landmark {
  id: string;
  zh: string;
  en: string;
  lat: number;
  lon: number;
}

export interface SpotsData {
  spots: SpotLite[];
  landmarks: Landmark[];
  operators: Record<string, Operator>;
}

export interface Introduction {
  id: number;
  nickname: string;
  tip: string | null;
  hours: Hours | null;
  onSite: boolean;
  at: string;
  /** 有幾個人說因為這則介紹去了（不含介紹者本人，同一裝置只算一次） */
  thanks: number;
  /** 目前這個瀏覽器已經感謝過 */
  thanked: boolean;
  /** 是目前這個瀏覽器寫的 */
  own: boolean;
}

/** GET /api/spots/:id */
export interface SpotLive extends Live {
  /** 這個瀏覽器回答過這個地方 */
  answered: boolean;
  introductions: Introduction[];
  /** 這個瀏覽器是介紹者時才有 */
  me: { nickname: string; mine: { tip: string | null; hours: Hours | null } | null } | null;
}

/** GET /api/me 的一則介紹 */
export interface MyIntroduction {
  spotId: string;
  name: string;
  /** 地點是否還在清單裡 */
  available: boolean;
  tip: string | null;
  hidden: boolean;
  thanks: number;
}
