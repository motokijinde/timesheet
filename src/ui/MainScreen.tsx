import { useRef, useState } from 'react';
import { isoDate } from '../domain/date';
import { needsPaidLeaveReset } from '../domain/leave';
import { resolveEnd, roundStart } from '../domain/rules';
import type { IsoDate } from '../domain/types';
import { store } from '../data/store';
import { buildMonthFiles, deliver } from '../excel/export';
import { useAppState } from './App';
import { Calendar } from './Calendar';
import { EditDialog } from './EditDialog';
import { SettingsDialog } from './SettingsDialog';

const LAST_MONTH_KEY = 'last-viewed-month';

const initialMonth = () => {
  const saved = localStorage.getItem(LAST_MONTH_KEY);
  if (saved && /^\d{4}-\d{2}$/.test(saved)) return { year: Number(saved.slice(0, 4)), month: Number(saved.slice(5)) };
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
};

/** Teams 用の時刻（例: 9:00） */
const clock = (m: number) => `${Math.floor(m / 60) % 24}:${String(m % 60).padStart(2, '0')}`;

export function MainScreen() {
  const { email, days, settings, sync, loaded } = useAppState();
  const [{ year, month }, setMonth] = useState(initialMonth);
  const [editing, setEditing] = useState<IsoDate | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [ready, setReady] = useState<File[] | null>(null);
  const [busy, setBusy] = useState(false);
  const msgTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const toast = (text: string, error = false) => {
    setMsg({ text, error });
    clearTimeout(msgTimer.current);
    msgTimer.current = setTimeout(() => setMsg(null), 4000);
  };

  const changeMonth = (delta: number) => {
    const d = new Date(year, month - 1 + delta, 1);
    const next = { year: d.getFullYear(), month: d.getMonth() + 1 };
    localStorage.setItem(LAST_MONTH_KEY, `${next.year}-${String(next.month).padStart(2, '0')}`);
    setMonth(next);
    setReady(null);
  };

  const copy = (text: string) =>
    navigator.clipboard.writeText(text).then(
      () => toast('記録して、Teams 用にコピーしたよ'),
      () => toast('記録したよ（コピーはできなかった）'),
    );

  const punchStart = (place: string) => {
    const now = new Date();
    const date = isoDate(now);
    const start = roundStart(now.getHours() * 60 + now.getMinutes());
    const day = days[date];
    store.saveDay(date, { ...day, start, end: undefined, place });
    void copy(`作業開始　${place}　${clock(start)}`);
  };

  const punchEnd = () => {
    const { date, end } = resolveEnd(new Date(), days);
    store.saveDay(date, { ...days[date], end });
    void copy(`作業終了　${clock(end)}`);
  };

  const prepareExport = async () => {
    setBusy(true);
    try {
      const { files, blanks } = await buildMonthFiles(year, month);
      setReady(files);
      if (blanks.length) toast(`空欄の平日が${blanks.length}日あるよ（そのまま出すね）`);
    } catch (e) {
      toast((e as Error).message || '作れませんでした', true);
    } finally {
      setBusy(false);
    }
  };

  const today = isoDate(new Date());

  return (
    <div className="card">
      <div className="top-actions">
        <button className="badge" onClick={() => setSettingsOpen(true)} aria-label="設定">⚙ 設定</button>
        <button className="badge" onClick={() => confirm('ログアウトしますか？') && void store.logout()} title={email ?? ''}>ログアウト</button>
      </div>

      <h2>勤務報告ポチるだけ</h2>
      <div className={`msg ${msg?.error ? 'error' : ''}`} role="status" aria-live="polite">
        {msg?.text ?? (!loaded ? '読み込み中…' : sync === 'syncing' ? '送信中…' : '')}
      </div>

      {sync === 'error' && (
        <div className="banner error">
          送れていない記録があるよ（あとで自動で送り直す）
          <button onClick={() => void store.sync()}>今すぐ送る</button>
        </div>
      )}
      {loaded && needsPaidLeaveReset(settings, today) && (
        <div className="banner">
          有給の日数を設定し直してね
          <button onClick={() => setSettingsOpen(true)}>設定</button>
        </div>
      )}

      <div className="btn-group">
        <button className="btn-start" onClick={() => punchStart('出社')}>出社で開始</button>
        <button className="btn-start" onClick={() => punchStart('在宅')}>在宅で開始</button>
        <button className="btn-end" onClick={punchEnd}>作業を終了する</button>
      </div>

      <div className="month-selector">
        <button className="nav-btn" onClick={() => changeMonth(-1)}>◀ 前月</button>
        <div className="label">{year}年 {month}月</div>
        <button className="nav-btn" onClick={() => changeMonth(1)}>次月 ▶</button>
      </div>

      <Calendar year={year} month={month} onSelect={(d) => { setReady(null); setEditing(d); }} />

      <div className="footer">
        {ready ? (
          <button className="copy-btn" onClick={() => void deliver(ready).then(() => setReady(null))}>
            {ready.length}個のファイルを共有・保存
          </button>
        ) : (
          <button className="copy-btn" disabled={busy} onClick={() => void prepareExport()}>
            {busy ? '作成中…' : `${month}月分を書き出す`}
          </button>
        )}
      </div>

      {editing && <EditDialog date={editing} onClose={() => setEditing(null)} />}
      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}
