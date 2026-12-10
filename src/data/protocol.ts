/**
 * 画面と GAS のあいだのやりとりの形。GAS 側（gas/src）からも読み込む。
 * GAS は CORS の事前確認（OPTIONS）に答えられないので、すべて text/plain の POST で送る。
 */
import type { Day, IsoDate, Settings } from '../domain/types';

export type TemplateKind = 'timesheet' | 'leave';

export type Request =
  | { op: 'login'; idToken: string }
  | { op: 'logout'; session: string }
  | { op: 'load'; session: string }
  /** days の null はその日の記録を消す */
  | { op: 'save'; session: string; days: Record<IsoDate, Day | null>; settings?: Settings }
  | { op: 'getTemplate'; session: string; kind: TemplateKind }
  | { op: 'putTemplate'; session: string; kind: TemplateKind; base64: string };

export interface ResponseMap {
  login: { session: string; email: string };
  logout: Record<never, never>;
  load: { days: Record<IsoDate, Day>; settings: Settings | null };
  save: Record<never, never>;
  getTemplate: { base64: string | null };
  putTemplate: Record<never, never>;
}

export type Response<K extends keyof ResponseMap> =
  | ({ ok: true } & ResponseMap[K])
  | { ok: false; error: ErrorCode };

/** unauthorized はログインし直しが必要 */
export type ErrorCode = 'unauthorized' | 'bad-request' | 'server-error';
