import { useState } from 'react';
import { isoDate } from '../domain/date';
import { fiscalYear, paidLeaveRemaining } from '../domain/leave';
import { store } from '../data/store';
import type { TemplateKind } from '../data/protocol';
import { useAppState } from './App';
import { Dialog } from './Dialog';

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const { settings, days } = useAppState();
  const year = String(fiscalYear(isoDate(new Date())));
  const [name, setName] = useState(settings.name);
  const [baseDate, setBaseDate] = useState(settings.paidLeave?.baseDate ?? `${year}-04-01`);
  const [paidDays, setPaidDays] = useState(settings.paidLeave ? String(settings.paidLeave.days) : '');
  const [nextNo, setNextNo] = useState(String(settings.nextLeaveNumber[year] ?? 1));
  const [status, setStatus] = useState('');

  const remaining = paidLeaveRemaining(days, settings, isoDate(new Date()));

  const save = () => {
    const n = Number(paidDays);
    store.saveSettings({
      ...settings,
      name: name.trim(),
      paidLeave: paidDays.trim() && Number.isFinite(n) ? { baseDate, days: n } : null,
      nextLeaveNumber: { ...settings.nextLeaveNumber, [year]: Math.max(1, Number(nextNo) || 1) },
    });
    onClose();
  };

  const upload = async (kind: TemplateKind, file: File | undefined) => {
    if (!file) return;
    setStatus('アップロード中…');
    try {
      await store.putTemplate(kind, new Uint8Array(await file.arrayBuffer()));
      setStatus(`${kind === 'timesheet' ? '勤務表' : '休暇届'}のテンプレートを登録したよ`);
    } catch {
      setStatus('アップロードできませんでした');
    }
  };

  return (
    <Dialog title="設定" onClose={onClose}>
      <div className="form-item">
        <label className="lbl" htmlFor="name">苗字（休暇届の番号・ファイル名に使う）</label>
        <input id="name" type="text" value={name} placeholder="山田" onChange={(e) => setName(e.target.value)} />
      </div>

      <div className="section">有給</div>
      <div className="form-item row">
        <div>
          <label className="lbl" htmlFor="baseDate">いつ時点</label>
          <input id="baseDate" type="date" value={baseDate} onChange={(e) => setBaseDate(e.target.value)} />
        </div>
        <div>
          <label className="lbl" htmlFor="paidDays">日数</label>
          <input id="paidDays" type="number" inputMode="decimal" step="0.5" value={paidDays} onChange={(e) => setPaidDays(e.target.value)} />
        </div>
      </div>
      <p className="note">毎年 4/1 に設定し直してね。{remaining !== null && `今の残り: ${remaining}日`}</p>

      <div className="section">休暇届</div>
      <div className="form-item">
        <label className="lbl" htmlFor="nextNo">{year}年度の次の番号</label>
        <input id="nextNo" type="number" inputMode="numeric" min={1} value={nextNo} onChange={(e) => setNextNo(e.target.value)} />
      </div>

      <div className="section">Excel のテンプレート（.xls）</div>
      <div className="form-item">
        <label className="lbl" htmlFor="tpl-timesheet">勤務表</label>
        <input id="tpl-timesheet" type="file" accept=".xls" onChange={(e) => void upload('timesheet', e.target.files?.[0])} />
      </div>
      <div className="form-item">
        <label className="lbl" htmlFor="tpl-leave">休暇届</label>
        <input id="tpl-leave" type="file" accept=".xls" onChange={(e) => void upload('leave', e.target.files?.[0])} />
      </div>
      <p className="note">{status || '前に提出したファイルをそのまま登録すればOK。中身は書き出すときに上書きされるよ'}</p>

      <button className="btn-primary" onClick={save}>保存する</button>
      <button className="btn-close" onClick={onClose}>閉じる</button>
    </Dialog>
  );
}
