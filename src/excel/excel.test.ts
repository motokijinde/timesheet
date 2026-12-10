/**
 * 実物のテンプレートは個人情報を含むのでリポジトリに入れない。
 * fixtures/ に timesheet.xls と leave.xls を置いたときだけ実行する。
 */
import * as CFB from 'cfb';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { leaveGroups } from '../domain/leave';
import { emptySettings, type Days } from '../domain/types';
import { patchFirstSheet } from './biff';
import { leaveFormValues, timesheetValues } from './forms';
import { fillXls } from './xls';

const load = (name: string) => new Uint8Array(readFileSync(new URL(`../../fixtures/${name}`, import.meta.url)));
const has = (name: string) => existsSync(new URL(`../../fixtures/${name}`, import.meta.url));
const workbook = (xls: Uint8Array) => Uint8Array.from(CFB.find(CFB.read(xls, { type: 'array' }), 'Workbook')!.content as ArrayLike<number>);

/** 位置情報が実在する記録の境目を指しているか確かめる */
const checkOffsets = (stream: Uint8Array) => {
  const dv = new DataView(stream.buffer, stream.byteOffset, stream.byteLength);
  const recs: { id: number; pos: number; len: number }[] = [];
  for (let p = 0; p + 4 <= stream.length; p += 4 + dv.getUint16(p + 2, true)) recs.push({ id: dv.getUint16(p, true), pos: p, len: dv.getUint16(p + 2, true) });
  const at = new Map(recs.map((r) => [r.pos, r]));
  for (const r of recs) {
    const o = r.pos + 4;
    if (r.id === 0x0085) expect(at.get(dv.getUint32(o, true))?.id).toBe(0x0809);
    if (r.id === 0x020b) for (let k = 16; k < r.len; k += 4) expect(at.get(dv.getUint32(o + k, true))?.id).toBe(0x00d7);
  }
};

const t = (h: number, m = 0) => h * 60 + m;

describe.skipIf(!has('timesheet.xls'))('勤務表の書き出し', () => {
  it('何も書き換えなければ、数式の再計算の印以外は元と同じ大きさ', () => {
    const wb = workbook(load('timesheet.xls'));
    expect(patchFirstSheet(wb, {}).length).toBe(wb.length);
  });

  it('1 か月分を書き込める', () => {
    const days: Days = {
      '2026-12-01': { start: t(9), end: t(18), place: '出社' },
      '2026-12-02': { start: t(13), end: t(25, 30), place: '在宅', manual: { night: t(3) }, note: 'リリース作業' },
      '2026-12-03': { off: { kind: 'paid', part: 'full', reason: '私用' } },
      '2026-12-04': { off: { kind: 'paid', part: 'full', reason: '私用' } },
      '2026-12-06': { start: t(9), end: t(17, 30), place: '出社' },
      '2026-12-07': { off: { kind: 'compensatory' } },
      '2026-12-29': { off: { kind: 'special', name: '年末年始休暇' } },
    };
    const settings = { ...emptySettings(), name: '山田', leaveNumbers: { '2026-12-03': 9 }, paidLeave: { baseDate: '2026-04-01', days: 40 } };
    const values = timesheetValues(2026, 12, days, settings, leaveGroups(days, 2026, 12));
    expect(values.M11).toBe('有給休暇：２６年休暇届出（山田）-0009');
    expect(values.D5).toBe(38);
    const out = fillXls(load('timesheet.xls'), values);
    checkOffsets(workbook(out));
    if (process.env.WRITE_SAMPLE) writeFileSync(process.env.WRITE_SAMPLE, out);
  });
});

describe.skipIf(!has('leave.xls'))('休暇届の書き出し', () => {
  it('番号・期間・日数を書き込める', () => {
    const days: Days = { '2026-12-21': { off: { kind: 'paid', part: 'full', reason: '私用' } }, '2026-12-22': { off: { kind: 'paid', part: 'full', reason: '私用' } } };
    const [g] = leaveGroups(days, 2026, 12);
    const settings = { ...emptySettings(), name: '山田', leaveNumbers: { '2026-12-21': 10 } };
    const values = leaveFormValues(g, settings, new Date(2026, 11, 25));
    expect(values).toMatchObject({ I4: '26年山田-0010', H20: 2, I22: '全日' });
    const out = fillXls(load('leave.xls'), values);
    checkOffsets(workbook(out));
    if (process.env.WRITE_LEAVE) writeFileSync(process.env.WRITE_LEAVE, out);
  });
});
