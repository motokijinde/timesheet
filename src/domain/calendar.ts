import { holidays } from '@holiday-jp/holiday_jp';
import { parseIsoDate } from './date';
import type { Day, IsoDate } from './types';

/** 祝日名（祝日でなければ undefined） */
export const holidayName = (date: IsoDate): string | undefined =>
  (holidays as Record<string, { name: string } | undefined>)[date]?.name;

export const isWeekend = (date: IsoDate): boolean => {
  const dow = parseIsoDate(date).getDay();
  return dow === 0 || dow === 6;
};

/** 土日・祝日 */
export const isRestDay = (date: IsoDate): boolean => isWeekend(date) || holidayName(date) !== undefined;

/** 勤務表の「種別」。休みの日でも働いたら平日 */
export const sheetDayType = (date: IsoDate, day: Day | undefined): '平日' | '休日' =>
  isRestDay(date) && day?.start === undefined ? '休日' : '平日';
