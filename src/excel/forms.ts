/**
 * 提出用の勤務表と休暇届に書き込む値を作る。
 * セルの位置は会社の様式に合わせている。
 */
import { holidayName, sheetDayType } from '../domain/calendar';
import { datesOfMonth, isoDate } from '../domain/date';
import { leaveFormNo, leaveNote, paidLeaveRemaining, type LeaveGroup } from '../domain/leave';
import { workTime } from '../domain/rules';
import type { Day, Days, Settings } from '../domain/types';
import type { CellValues } from './biff';
import { excelDate, excelTime } from './xls';

/** 勤務表の 1 日目の行。31 日目は 39 行目 */
const FIRST_ROW = 9;
const DAY_COLUMNS = ['C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M'] as const;

/** 休暇の日数欄（I 列）に入れる値 */
const leaveDays = (day: Day | undefined): number => {
  const off = day?.off;
  if (off?.kind === 'paid') return off.part === 'full' ? 1 : 0.5;
  if (off?.kind === 'special') return 1;
  return 0;
};

/** 備考欄 */
const remarks = (date: string, day: Day | undefined, settings: Settings, leaveStartOf: Map<string, string>): string => {
  const off = day?.off;
  const parts = [
    holidayName(date),
    off?.kind === 'special' ? off.name : undefined,
    off?.kind === 'compensatory' ? '代休' : undefined,
    off?.kind === 'paid' ? paidNote(leaveStartOf.get(date)!, settings) : undefined,
    day?.note,
  ];
  return parts.filter(Boolean).join('、');
};

const paidNote = (start: string, settings: Settings) => {
  const n = settings.leaveNumbers[start];
  return n === undefined ? '有給休暇' : leaveNote(start, settings.name, n);
};

export const timesheetValues = (
  year: number, month: number, days: Days, settings: Settings, groups: LeaveGroup[],
): CellValues => {
  const leaveStartOf = new Map<string, string>();
  for (const g of groups) for (const d of datesOfMonth(year, month)) if (d >= g.start && d <= g.end) leaveStartOf.set(d, g.start);

  const dates = datesOfMonth(year, month);
  const v: CellValues = { A1: year, D1: month };
  const remaining = paidLeaveRemaining(days, settings, dates.at(-1)!);
  if (remaining !== null) v.D5 = remaining;

  for (let i = 0; i < 31; i++) {
    const row = FIRST_ROW + i;
    const date = dates[i];
    if (!date) {
      for (const c of DAY_COLUMNS) v[`${c}${row}`] = null; // その月に無い日
      continue;
    }
    const day = days[date];
    const work = day ? workTime(day) : null;
    Object.assign(v, {
      [`C${row}`]: sheetDayType(date, day),
      [`D${row}`]: day?.start !== undefined ? excelTime(day.start) : 0,
      [`E${row}`]: day?.end !== undefined ? excelTime(day.end) : 0,
      [`F${row}`]: excelTime(work?.inHours ?? 0),
      [`G${row}`]: excelTime(work?.overtime ?? 0),
      [`H${row}`]: excelTime(work?.night ?? 0),
      [`I${row}`]: leaveDays(day),
      [`J${row}`]: 0,
      [`K${row}`]: 0,
      [`L${row}`]: day?.place ?? '',
      [`M${row}`]: remarks(date, day, settings, leaveStartOf),
    });
  }
  return v;
};

const PART_LABEL = { full: '全日', am: '午前', pm: '午後' } as const;

export const leaveFormValues = (group: LeaveGroup, settings: Settings, today = new Date()): CellValues => {
  const applied = excelDate(isoDate(today));
  return {
    I4: leaveFormNo(group.start, settings.name, settings.leaveNumbers[group.start]),
    C6: applied, // 申請日
    I6: applied, // 承認日
    C20: excelDate(group.start),
    F20: excelDate(group.end),
    H20: group.days,
    I22: PART_LABEL[group.part],
    B24: group.reason,
  };
};

/** 勤務も休みも入っていない平日（お知らせ用） */
export const blankWorkdays = (year: number, month: number, days: Days): string[] =>
  datesOfMonth(year, month).filter((d) => sheetDayType(d, days[d]) === '平日' && !days[d]?.off && !days[d]?.start);
