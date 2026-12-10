import * as CFB from 'cfb';
import { patchFirstSheet, type CellValues } from './biff';

/**
 * .xls テンプレートの 1 枚目のシートに値を書き込んだ新しいファイルを作る。
 * .xls は中にファイルを持つ入れ物（OLE）なので、Workbook だけ差し替えて包み直す。
 */
export const fillXls = (template: Uint8Array, values: CellValues): Uint8Array<ArrayBuffer> => {
  const doc = CFB.read(template, { type: 'array' });
  const entry = CFB.find(doc, 'Workbook');
  if (!entry?.content) throw new Error('Excel 97-2003 形式（.xls）のファイルではありません');
  const patched = patchFirstSheet(Uint8Array.from(entry.content as ArrayLike<number>), values);
  CFB.utils.cfb_add(doc, '/Workbook', patched);
  return Uint8Array.from(CFB.write(doc, { type: 'array' }) as ArrayLike<number>);
};

/** 日付 → Excel のシリアル値 */
export const excelDate = (iso: string): number => {
  const [y, m, d] = iso.split('-').map(Number);
  return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86_400_000;
};

/** 分 → Excel の時刻（1 日 = 1） */
export const excelTime = (minutes: number): number => minutes / 1440;
