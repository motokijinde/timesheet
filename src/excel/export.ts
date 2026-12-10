/**
 * 月末の提出物（勤務表と有給の休暇届）を作って、共有またはダウンロードする。
 * 何回でも出し直せる。変わらないのは休暇届の番号だけ。
 */
import { assignLeaveNumbers, leaveFileName, leaveGroups, timesheetFileName } from '../domain/leave';
import { store } from '../data/store';
import { blankWorkdays, leaveFormValues, timesheetValues } from './forms';
import { fillXls } from './xls';

export interface ExportResult {
  files: File[];
  /** 空欄のまま出した平日 */
  blanks: string[];
}

/** その月の提出ファイルを作る（共有は deliver で、ボタンを押した直後に行う） */
export async function buildMonthFiles(year: number, month: number): Promise<ExportResult> {
  const { days } = store.getState();
  const groups = leaveGroups(days, year, month);

  const before = store.getState().settings;
  if (!before.name) throw new Error('設定で苗字を入れてください');
  // 番号の無い届に番号を付けて保存する
  const settings = assignLeaveNumbers(groups, before);
  if (JSON.stringify(settings) !== JSON.stringify(before)) store.saveSettings(settings);

  const timesheet = await store.getTemplate('timesheet');
  if (!timesheet) throw new Error('設定で勤務表のテンプレートを登録してください');
  const leave = groups.length ? await store.getTemplate('leave') : null;
  if (groups.length && !leave) throw new Error('設定で休暇届のテンプレートを登録してください');

  const files = [
    new File([fillXls(timesheet, timesheetValues(year, month, days, settings, groups))], timesheetFileName(year, month, settings.name), { type: XLS }),
    ...groups.map((g) => {
      const n = settings.leaveNumbers[g.start];
      return new File([fillXls(leave!, leaveFormValues(g, settings))], leaveFileName(g.start, settings.name, n), { type: XLS });
    }),
  ];
  return { files, blanks: blankWorkdays(year, month, days) };
}

const XLS = 'application/vnd.ms-excel';

/**
 * iPhone なら共有シート（メール・ファイルに保存など）、それ以外はダウンロード。
 * 共有シートはタップの直後でないと開けないので、通信を待たずに呼ぶこと。
 */
export async function deliver(files: File[]) {
  if (navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return; // 共有をやめた
    }
  }
  for (const f of files) {
    const url = URL.createObjectURL(f);
    const a = Object.assign(document.createElement('a'), { href: url, download: f.name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}
