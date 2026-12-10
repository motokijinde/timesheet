/**
 * 保存先。
 * - 勤務の記録と設定: スプレッドシート（初回に自動で作る）
 * - Excel のテンプレート: Google ドライブのファイル（初回に自動で作る）
 * スプレッドシートを人が直接いじることはないので、1 日 1 行で中身は JSON にしている。
 */
import type { TemplateKind } from '../../src/data/protocol';
import type { Day, IsoDate, Settings } from '../../src/domain/types';

const props = () => PropertiesService.getScriptProperties();

const spreadsheet = (): GoogleAppsScript.Spreadsheet.Spreadsheet => {
  const id = props().getProperty('SPREADSHEET_ID');
  if (id) return SpreadsheetApp.openById(id);
  const ss = SpreadsheetApp.create('勤務報告ポチるだけ（データ）');
  ss.getSheets()[0].setName('days').getRange('A:A').setNumberFormat('@');
  ss.insertSheet('settings');
  props().setProperty('SPREADSHEET_ID', ss.getId());
  return ss;
};

const sheet = (name: 'days' | 'settings') => spreadsheet().getSheetByName(name)!;

export const readDays = (): Record<IsoDate, Day> => {
  const s = sheet('days');
  if (s.getLastRow() === 0) return {};
  const rows = s.getRange(1, 1, s.getLastRow(), 2).getValues() as [string, string][];
  return Object.fromEntries(rows.map(([date, json]) => [String(date), JSON.parse(json) as Day]));
};

/** 差分を当てて、日付順に全体を書き直す（呼ぶ側でロックを取ること） */
export const writeDays = (changes: Record<IsoDate, Day | null>): void => {
  const days = readDays();
  for (const [date, day] of Object.entries(changes)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`日付が変です: ${date}`);
    if (day) days[date] = day;
    else delete days[date];
  }
  const rows = Object.keys(days).sort().map((date) => [date, JSON.stringify(days[date])]);
  const s = sheet('days');
  s.clearContents();
  if (rows.length) s.getRange(1, 1, rows.length, 2).setValues(rows);
};

export const readSettings = (): Settings | null => {
  const v = sheet('settings').getRange('A1').getValue() as string;
  return v ? (JSON.parse(v) as Settings) : null;
};

export const writeSettings = (settings: Settings): void => {
  sheet('settings').getRange('A1').setValue(JSON.stringify(settings));
};

const templateProp = (kind: TemplateKind) => `TEMPLATE_${kind.toUpperCase()}`;

export const readTemplate = (kind: TemplateKind): string | null => {
  const id = props().getProperty(templateProp(kind));
  return id ? Utilities.base64Encode(DriveApp.getFileById(id).getBlob().getBytes()) : null;
};

export const writeTemplate = (kind: TemplateKind, base64: string): void => {
  const blob = Utilities.newBlob(Utilities.base64Decode(base64), 'application/vnd.ms-excel', `template-${kind}.xls`);
  const old = props().getProperty(templateProp(kind));
  const file = DriveApp.createFile(blob);
  props().setProperty(templateProp(kind), file.getId());
  if (old) DriveApp.getFileById(old).setTrashed(true);
};
