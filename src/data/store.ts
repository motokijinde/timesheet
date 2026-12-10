/**
 * アプリの状態と、サーバーとの同期。
 *
 * 同期の考え方:
 * - 変更はまず手元に反映して、「送信待ち（outbox）」に日付ごとの最終状態を入れる
 * - 送信は同時に 1 つだけ。送信待ちをまとめて送る
 * - 送るのは「その日の最終状態」なので、何回送り直しても結果は同じ
 * - 送信中にさらに変更されたら、その日は送信待ちに残して次の回で送る
 * - 起動時・オンライン復帰時・アプリに戻ったとき・失敗後しばらくして、自動で送り直す
 */
import type { Day, Days, IsoDate, Settings } from '../domain/types';
import { emptySettings } from '../domain/types';
import { api, ApiError } from './api';
import type { TemplateKind } from './protocol';

export type SyncStatus = 'idle' | 'syncing' | 'error';

export interface State {
  session: string | null;
  email: string | null;
  days: Days;
  settings: Settings;
  /** 送信待ちの日付 */
  pending: ReadonlySet<IsoDate>;
  sync: SyncStatus;
  /** 最初の読み込みが終わったか */
  loaded: boolean;
}

const STORAGE_KEY = 'timesheet-v2';
interface Persisted {
  session: string | null;
  email: string | null;
  days: Days;
  settings: Settings;
  outbox: Record<IsoDate, Day | null>;
  settingsDirty: boolean;
}

const RETRY_MAX_MS = 60_000;

class Store {
  private listeners = new Set<() => void>();
  private outbox: Record<IsoDate, Day | null>;
  private settingsDirty: boolean;
  private syncing: Promise<void> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private retryDelay = 2_000;
  state: State;

  constructor() {
    const p = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Persisted | null;
    this.outbox = p?.outbox ?? {};
    this.settingsDirty = p?.settingsDirty ?? false;
    this.state = {
      session: p?.session ?? null,
      email: p?.email ?? null,
      days: p?.days ?? {},
      settings: { ...emptySettings(), ...p?.settings },
      pending: new Set(Object.keys(this.outbox)),
      sync: 'idle',
      loaded: false,
    };
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getState = () => this.state;

  private set(patch: Partial<State>) {
    this.state = { ...this.state, ...patch, pending: new Set(Object.keys(this.outbox)) };
    const { session, email, days, settings } = this.state;
    const persisted: Persisted = { session, email, days, settings, outbox: this.outbox, settingsDirty: this.settingsDirty };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(persisted));
    this.listeners.forEach((fn) => fn());
  }

  // ---- ログイン ----

  async login(idToken: string) {
    const { session, email } = await api.login(idToken);
    this.set({ session, email });
    await this.refresh();
  }

  /** ログアウトしても、送っていない変更は消さない（使うのは自分だけなので） */
  async logout() {
    const { session } = this.state;
    if (session) api.call(session, 'logout', {}).catch(() => {});
    this.set({ session: null, email: null });
  }

  // ---- 読み込み ----

  /** サーバーの内容を読み込み、送信待ちの変更を上に重ねる */
  async refresh() {
    const { session } = this.state;
    if (!session) return;
    try {
      await this.sync();
      const { days, settings } = await api.call(session, 'load', {});
      const merged = { ...days };
      for (const [date, day] of Object.entries(this.outbox)) {
        if (day) merged[date] = day;
        else delete merged[date];
      }
      this.set({
        days: merged,
        settings: this.settingsDirty ? this.state.settings : { ...emptySettings(), ...settings },
        loaded: true,
      });
    } catch (e) {
      this.handleError(e);
      this.set({ loaded: true });
    }
  }

  // ---- 変更 ----

  /** その日の記録を置き換える。undefined なら消す */
  saveDay(date: IsoDate, day: Day | undefined) {
    const days = { ...this.state.days };
    if (day) days[date] = day;
    else delete days[date];
    this.outbox = { ...this.outbox, [date]: day ?? null };
    this.set({ days });
    void this.sync();
  }

  saveSettings(settings: Settings) {
    this.settingsDirty = true;
    this.set({ settings });
    void this.sync();
  }

  // ---- 同期 ----

  /** 送信待ちを送る。同時に 1 つしか走らない */
  sync(): Promise<void> {
    this.syncing ??= this.runSync().finally(() => {
      this.syncing = null;
    });
    return this.syncing;
  }

  private async runSync() {
    clearTimeout(this.retryTimer);
    const { session } = this.state;
    if (!session) return;
    while (Object.keys(this.outbox).length || this.settingsDirty) {
      const sent = this.outbox;
      const sentSettings = this.settingsDirty ? this.state.settings : undefined;
      this.set({ sync: 'syncing' });
      try {
        await api.call(session, 'save', { days: sent, settings: sentSettings });
      } catch (e) {
        this.handleError(e);
        this.retryTimer = setTimeout(() => void this.sync(), this.retryDelay);
        this.retryDelay = Math.min(this.retryDelay * 2, RETRY_MAX_MS);
        return;
      }
      // 送っている間に変わった日は残す
      const rest: Record<IsoDate, Day | null> = {};
      for (const [date, day] of Object.entries(this.outbox)) if (sent[date] !== day) rest[date] = day;
      this.outbox = rest;
      if (sentSettings === this.state.settings) this.settingsDirty = false;
      this.retryDelay = 2_000;
    }
    this.set({ sync: 'idle' });
  }

  private handleError(e: unknown) {
    if (e instanceof ApiError && e.code === 'unauthorized') this.set({ session: null, email: null, sync: 'error' });
    else this.set({ sync: 'error' });
    console.error(e);
  }

  // ---- テンプレート ----

  /** サーバーから取る。オフラインなら前回取ったものを使う */
  async getTemplate(kind: TemplateKind): Promise<Uint8Array | null> {
    const { session } = this.state;
    if (!session) throw new ApiError('unauthorized');
    const cacheKey = `template-${kind}`;
    let base64: string | null;
    try {
      base64 = (await api.call(session, 'getTemplate', { kind })).base64;
      if (base64) localStorage.setItem(cacheKey, base64);
    } catch (e) {
      base64 = localStorage.getItem(cacheKey);
      if (!base64) throw e;
    }
    return base64 ? Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)) : null;
  }

  async putTemplate(kind: TemplateKind, bytes: Uint8Array) {
    const { session } = this.state;
    if (!session) throw new ApiError('unauthorized');
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    await api.call(session, 'putTemplate', { kind, base64: btoa(bin) });
    localStorage.setItem(`template-${kind}`, btoa(bin));
  }
}

export const store = new Store();

// 自動で送り直すきっかけ
window.addEventListener('online', () => void store.sync());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void store.refresh();
});
