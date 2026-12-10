/**
 * 保存先。
 * - 勤務の記録と設定: スプレッドシート（初回に自動で作る）
 * - Excel のテンプレート: 同じスプレッドシートの template-〜 シート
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

/**
 * テンプレートは base64 にして、シートの A 列に区切って入れる（1 セル 5 万文字までなので）。
 * 頭に "b" を付けて、"=" や "+" で始まる文字列が数式として読まれないようにしている。
 */
const CHUNK = 40000;
const templateSheet = (kind: TemplateKind) => {
  const ss = spreadsheet();
  const name = `template-${kind}`;
  return ss.getSheetByName(name) ?? ss.insertSheet(name);
};

export const readTemplate = (kind: TemplateKind): string | null => {
  const s = templateSheet(kind);
  if (s.getLastRow() === 0) return null;
  return (s.getRange(1, 1, s.getLastRow(), 1).getValues() as [string][]).map(([v]) => String(v).slice(1)).join('');
};

export const writeTemplate = (kind: TemplateKind, base64: string): void => {
  const rows: [string][] = [];
  for (let i = 0; i < base64.length; i += CHUNK) rows.push(['b' + base64.slice(i, i + CHUNK)]);
  const s = templateSheet(kind);
  s.clearContents();
  s.getRange(1, 1, rows.length, 1).setValues(rows);
};
