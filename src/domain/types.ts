/** 'YYYY-MM-DD' */
export type IsoDate = string;

/** 0:00 からの分。日をまたぐ退出は 1440 以上（25:00 = 1500） */
export type Minutes = number;

/** 休みの種類 */
export type Off =
  | { kind: 'paid'; part: 'full' | 'am' | 'pm'; reason: string } // 有給（病欠も含む）。休暇届を出す
  | { kind: 'special'; name: string } // 特別休暇（夏季・冬季・GW など）
  | { kind: 'compensatory' }; // 代休

/** 自動計算をやめて手で入れた値 */
export interface Manual {
  break?: Minutes;
  inHours?: Minutes;
  overtime?: Minutes;
  night?: Minutes;
}

/** 1 日分の記録 */
export interface Day {
  start?: Minutes;
  end?: Minutes;
  place?: string;
  off?: Off;
  manual?: Manual;
  note?: string;
}

export type Days = Record<IsoDate, Day>;

export interface Settings {
  /** 苗字。休暇届の番号とファイル名に使う */
  name: string;
  /** 有給の日数と、それがいつ時点の数字か（毎年 4/1 に設定し直す） */
  paidLeave: { baseDate: IsoDate; days: number } | null;
  /** 休暇届の番号（届の初日 → 番号）。一度付けたら変えない */
  leaveNumbers: Record<IsoDate, number>;
  /** 西暦ごとの、次に付ける休暇届の番号 */
  nextLeaveNumber: Record<string, number>;
}

export const emptySettings = (): Settings => ({
  name: '',
  paidLeave: null,
  leaveNumbers: {},
  nextLeaveNumber: {},
});
