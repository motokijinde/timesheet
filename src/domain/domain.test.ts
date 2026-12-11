import { describe, expect, it } from 'vitest';
import { sheetDayType } from './calendar';
import {
  assignLeaveNumbers, leaveFileName, leaveFormNo, leaveGroups, leaveNote, needsPaidLeaveReset, paidLeaveRemaining, timesheetFileName,
} from './leave';
import { resolveEnd, roundEnd, roundStart, workTime } from './rules';
import { emptySettings, type Days } from './types';

const t = (h: number, m = 0) => h * 60 + m;

describe('打刻の丸め', () => {
  it('9:00 前の出勤は 9:00、それ以降は 10 分単位で切り上げ', () => {
    expect(roundStart(t(8, 12))).toBe(t(9));
    expect(roundStart(t(9, 1))).toBe(t(9, 10));
    expect(roundStart(t(13, 0))).toBe(t(13));
  });
  it('退出は 10 分単位で切り捨て', () => {
    expect(roundEnd(t(18, 39))).toBe(t(18, 30));
  });
  it('深夜に終了を押すと、終わっていない前の日の 24 時以降になる', () => {
    const days: Days = { '2026-12-10': { start: t(9) } };
    expect(resolveEnd(new Date(2026, 11, 11, 1, 35), days)).toEqual({ date: '2026-12-10', end: t(25, 30) });
    expect(resolveEnd(new Date(2026, 11, 11, 18, 5), days)).toEqual({ date: '2026-12-11', end: t(18) });
    expect(resolveEnd(new Date(2026, 11, 11, 8, 59), days)).toEqual({ date: '2026-12-10', end: t(32, 50) });
    expect(resolveEnd(new Date(2026, 11, 11, 9, 0), days)).toEqual({ date: '2026-12-11', end: t(9) });
  });
});

describe('時間の計算', () => {
  it('時間内は最大 7:30、残りは時間外（休憩 1 時間）', () => {
    expect(workTime({ start: t(9), end: t(18) })).toEqual({ break: 60, inHours: t(7, 30), overtime: 30, night: 0 });
  });
  it('会社にいたのが 6 時間以下なら休憩なし', () => {
    expect(workTime({ start: t(13), end: t(17, 30) })).toEqual({ break: 0, inHours: t(4, 30), overtime: 0, night: 0 });
  });
  it('遅く来て日をまたいでも、時間内は 7:30', () => {
    expect(workTime({ start: t(13), end: t(25) })).toEqual({ break: 60, inHours: t(7, 30), overtime: t(3, 30), night: 0 });
  });
  it('手で入れた値を優先する', () => {
    expect(workTime({ start: t(9), end: t(26), manual: { overtime: t(2), night: t(6) } }))
      .toEqual({ break: 60, inHours: t(7, 30), overtime: t(2), night: t(6) });
  });
  it('出勤か退出が無ければ計算しない', () => {
    expect(workTime({ start: t(9) })).toBeNull();
  });
});

describe('勤務表の種別', () => {
  it('土日・祝日は休日、でも働いたら平日', () => {
    expect(sheetDayType('2026-12-06', undefined)).toBe('休日'); // 日曜
    expect(sheetDayType('2026-12-06', { start: t(9) })).toBe('平日');
    expect(sheetDayType('2026-11-23', undefined)).toBe('休日'); // 勤労感謝の日
    expect(sheetDayType('2026-12-29', { off: { kind: 'special', name: '年末年始休暇' } })).toBe('平日');
    expect(sheetDayType('2026-12-07', { off: { kind: 'compensatory' } })).toBe('平日');
  });
});

describe('休暇届', () => {
  const paid = (part: 'full' | 'am' | 'pm' = 'full') => ({ off: { kind: 'paid' as const, part, reason: '私用' } });

  it('平日が続く有給は 1 枚、土日をはさんだら別、半休は単独', () => {
    const days: Days = {
      '2026-12-01': paid(), '2026-12-02': paid(), '2026-12-03': paid(),
      '2026-12-04': paid(), '2026-12-07': paid(), // 金曜と翌月曜
      '2026-12-10': paid('am'),
      '2026-12-14': { off: { kind: 'special', name: '冬季休暇' } }, // 届は出さない
    };
    expect(leaveGroups(days, 2026, 12).map((g) => [g.start, g.end, g.days, g.part])).toEqual([
      ['2026-12-01', '2026-12-04', 4, 'full'],
      ['2026-12-07', '2026-12-07', 1, 'full'],
      ['2026-12-10', '2026-12-10', 0.5, 'am'],
    ]);
  });

  it('番号は年度ごとの連番で、付けた番号は変わらない', () => {
    const days: Days = { '2026-12-01': paid(), '2026-12-07': paid() };
    const s0 = { ...emptySettings(), nextLeaveNumber: { '2026': 8 } };
    const s1 = assignLeaveNumbers(leaveGroups(days, 2026, 12), s0);
    expect(s1.leaveNumbers).toEqual({ '2026-12-01': 8, '2026-12-07': 9 });
    // 出し直しても同じ番号
    const s2 = assignLeaveNumbers(leaveGroups(days, 2026, 12), s1);
    expect(s2).toEqual(s1);
    // 1〜3 月は前の年度の続き、4 月から 1 に戻る
    const s3 = assignLeaveNumbers(leaveGroups({ '2027-01-12': paid() }, 2027, 1), s2);
    expect(s3.leaveNumbers['2027-01-12']).toBe(10);
    const s4 = assignLeaveNumbers(leaveGroups({ '2027-04-12': paid() }, 2027, 4), s3);
    expect(s4.leaveNumbers['2027-04-12']).toBe(1);
  });

  it('番号・備考・ファイル名の書式', () => {
    expect(leaveFormNo('2026-12-01', '山田', 8)).toBe('26年山田-0008');
    expect(leaveNote('2026-11-02', '山田', 7)).toBe('有給休暇：２６年休暇届出（山田）-0007');
    expect(leaveFormNo('2026-02-18', '山田', 9)).toBe('25年山田-0009');
    expect(leaveFileName('2027-03-01', '山田', 12)).toBe('２６年休暇届出_山田-0012.xls');
    expect(timesheetFileName(2026, 11, '山田')).toBe('２６１１勤務表山田.xls');
  });
});

describe('有給の残り', () => {
  it('基準日以降の有給だけ引く（半休は 0.5、特別休暇と代休は引かない）', () => {
    const days: Days = {
      '2026-03-31': { off: { kind: 'paid', part: 'full', reason: '' } },
      '2026-04-10': { off: { kind: 'paid', part: 'full', reason: '' } },
      '2026-05-01': { off: { kind: 'paid', part: 'pm', reason: '' } },
      '2026-08-13': { off: { kind: 'special', name: '夏季休暇' } },
      '2026-08-17': { off: { kind: 'compensatory' } },
    };
    const settings = { ...emptySettings(), paidLeave: { baseDate: '2026-04-01', days: 40 } };
    expect(paidLeaveRemaining(days, settings, '2026-04-30')).toBe(39);
    expect(paidLeaveRemaining(days, settings, '2026-12-31')).toBe(38.5);
  });
  it('4/1 を過ぎたら設定し直しを促す', () => {
    const settings = { ...emptySettings(), paidLeave: { baseDate: '2025-04-01', days: 40 } };
    expect(needsPaidLeaveReset(settings, '2026-03-31')).toBe(false);
    expect(needsPaidLeaveReset(settings, '2026-04-01')).toBe(true);
  });
});
