import type { IsoDate, Minutes } from './types';

const pad2 = (n: number) => String(n).padStart(2, '0');

/** ローカル時刻の日付を 'YYYY-MM-DD' にする */
export const isoDate = (d: Date): IsoDate =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

export const parseIsoDate = (s: IsoDate): Date => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const addDays = (s: IsoDate, n: number): IsoDate => {
  const d = parseIsoDate(s);
  d.setDate(d.getDate() + n);
  return isoDate(d);
};

/** その月の全日付 */
export const datesOfMonth = (year: number, month: number): IsoDate[] => {
  const last = new Date(year, month, 0).getDate();
  return Array.from({ length: last }, (_, i) => isoDate(new Date(year, month - 1, i + 1)));
};

/** 分 → 'H:mm'（日またぎは 25:00 のように表す） */
export const formatMinutes = (m: Minutes): string => `${Math.floor(m / 60)}:${pad2(m % 60)}`;

/** 分 → <input type="time"> 用の 'HH:mm'（24 時間以内に丸める） */
export const toTimeInput = (m: Minutes): string => {
  const d = m % 1440;
  return `${pad2(Math.floor(d / 60))}:${pad2(d % 60)}`;
};

/** 'HH:mm' または 'H:mm' → 分 */
export const parseTime = (s: string): Minutes | undefined => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : undefined;
};
