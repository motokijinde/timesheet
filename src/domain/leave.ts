/**
 * 有給と休暇届。
 * - 休暇届を出すのは有給のときだけ（特別休暇・代休は出さない）
 * - 平日が続く全日の有給は 1 枚にまとめる。土日・祝日をはさんだら別の届
 * - 半休はその日だけで 1 枚
 * - 番号は年度（4 月始まり）ごとの連番。「26年」は 2026/4〜2027/3。一度付けたら出し直しても変えない
 */
import { addDays, datesOfMonth } from './date';
import type { Days, IsoDate, Settings } from './types';

/** 年度（4 月始まり）。2027-03-31 → 2026 */
export const fiscalYear = (date: IsoDate): number => Number(date.slice(0, 4)) - (date.slice(5, 7) < '04' ? 1 : 0);

export interface LeaveGroup {
  start: IsoDate;
  end: IsoDate;
  days: number;
  part: 'full' | 'am' | 'pm';
  reason: string;
}

/** その月の休暇届の単位 */
export const leaveGroups = (days: Days, year: number, month: number): LeaveGroup[] => {
  const groups: LeaveGroup[] = [];
  for (const date of datesOfMonth(year, month)) {
    const off = days[date]?.off;
    if (off?.kind !== 'paid') continue;
    const last = groups.at(-1);
    const joins =
      last && off.part === 'full' && last.part === 'full' &&
      last.reason === off.reason && addDays(last.end, 1) === date;
    if (joins) {
      last.end = date;
      last.days += 1;
    } else {
      groups.push({ start: date, end: date, days: off.part === 'full' ? 1 : 0.5, part: off.part, reason: off.reason });
    }
  }
  return groups;
};

/** まだ番号の無い届に番号を付ける。新しい Settings を返す */
export const assignLeaveNumbers = (groups: LeaveGroup[], settings: Settings): Settings => {
  const leaveNumbers = { ...settings.leaveNumbers };
  const nextLeaveNumber = { ...settings.nextLeaveNumber };
  for (const g of groups) {
    if (leaveNumbers[g.start] !== undefined) continue;
    const year = String(fiscalYear(g.start));
    const n = nextLeaveNumber[year] ?? 1;
    leaveNumbers[g.start] = n;
    nextLeaveNumber[year] = n + 1;
  }
  return { ...settings, leaveNumbers, nextLeaveNumber };
};

const toFullWidth = (s: string) => s.replace(/[0-9]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0));
const yy = (date: IsoDate) => String(fiscalYear(date)).slice(2);
const no4 = (n: number) => String(n).padStart(4, '0');

/** 休暇届の「NO.」欄（例: 26年山田-0008） */
export const leaveFormNo = (start: IsoDate, name: string, n: number) => `${yy(start)}年${name}-${no4(n)}`;

/** 勤務表の備考（例: 有給休暇：２６年休暇届出（山田）-0008） */
export const leaveNote = (start: IsoDate, name: string, n: number) =>
  `有給休暇：${toFullWidth(yy(start))}年休暇届出（${name}）-${no4(n)}`;

/** 休暇届のファイル名（例: ２６年休暇届出_山田-0008.xls） */
export const leaveFileName = (start: IsoDate, name: string, n: number) =>
  `${toFullWidth(yy(start))}年休暇届出_${name}-${no4(n)}.xls`;

/** 勤務表のファイル名（例: ２６１２勤務表山田.xls） */
export const timesheetFileName = (year: number, month: number, name: string) =>
  `${toFullWidth(`${String(year).slice(2)}${String(month).padStart(2, '0')}`)}勤務表${name}.xls`;

/** 有給の残り日数（設定が無ければ null） */
export const paidLeaveRemaining = (days: Days, settings: Settings, upTo: IsoDate): number | null => {
  const base = settings.paidLeave;
  if (!base) return null;
  let used = 0;
  for (const [date, day] of Object.entries(days)) {
    if (day.off?.kind !== 'paid' || date < base.baseDate || date > upTo) continue;
    used += day.off.part === 'full' ? 1 : 0.5;
  }
  return base.days - used;
};

/** 4/1 を過ぎたのに、有給の日数がまだ前の年度のままか */
export const needsPaidLeaveReset = (settings: Settings, today: IsoDate): boolean => {
  const year = Number(today.slice(0, 4));
  const fiscalStart = `${today.slice(5) >= '04-01' ? year : year - 1}-04-01`;
  return !settings.paidLeave || settings.paidLeave.baseDate < fiscalStart;
};
