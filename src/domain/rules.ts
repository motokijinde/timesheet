/**
 * 会社の勤務ルール。
 * - 9:00 前に来ても 9:00 始業。出勤は 10 分単位で切り上げ、退出は 10 分単位で切り捨て
 * - 会社にいた時間が 6 時間を超えたら休憩 1 時間
 * - 時間内は最大 7:30、残りは時間外。遅刻は関係ない
 * - 深夜はふだん 0（必要なときだけ手入力）
 */
import { addDays, isoDate } from './date';
import type { Day, Days, IsoDate, Minutes } from './types';

export const WORK_START: Minutes = 9 * 60;
const ROUND: Minutes = 10;
export const STANDARD_WORK: Minutes = 7 * 60 + 30;
const BREAK: Minutes = 60;
const BREAK_AFTER: Minutes = 6 * 60;
/** この時刻より前の「終了」は、前の日の続き（日またぎ）として扱う */
const OVERNIGHT_LIMIT: Minutes = 9 * 60; // 8:59 までは前の日

const minutesOf = (d: Date): Minutes => d.getHours() * 60 + d.getMinutes();

/** 出勤打刻の時刻 */
export const roundStart = (m: Minutes): Minutes => Math.max(WORK_START, Math.ceil(m / ROUND) * ROUND);

/** 退出打刻の時刻 */
export const roundEnd = (m: Minutes): Minutes => Math.floor(m / ROUND) * ROUND;

/**
 * 「作業を終了する」を押したときに、どの日の何時として記録するか。
 * 0:00〜8:59 に押して、前の日が終わっていなければ前の日の 24 時以降にする。
 */
export const resolveEnd = (now: Date, days: Days): { date: IsoDate; end: Minutes } => {
  const today = isoDate(now);
  const m = minutesOf(now);
  const yesterday = addDays(today, -1);
  const y = days[yesterday];
  if (m < OVERNIGHT_LIMIT && !days[today]?.start && y?.start !== undefined && y.end === undefined) {
    return { date: yesterday, end: roundEnd(m + 1440) };
  }
  return { date: today, end: roundEnd(m) };
};

export interface WorkTime {
  break: Minutes;
  inHours: Minutes;
  overtime: Minutes;
  night: Minutes;
}

/** 出勤・退出から時間を出す。手入力した値があればそちらを優先する */
export const workTime = (day: Day): WorkTime | null => {
  const { start, end, manual = {} } = day;
  if (start === undefined || end === undefined) return null;
  const stay = Math.max(0, end - start);
  const brk = manual.break ?? (stay > BREAK_AFTER ? BREAK : 0);
  const work = Math.max(0, stay - brk);
  return {
    break: brk,
    inHours: manual.inHours ?? Math.min(work, STANDARD_WORK),
    overtime: manual.overtime ?? Math.max(0, work - STANDARD_WORK),
    night: manual.night ?? 0,
  };
};
