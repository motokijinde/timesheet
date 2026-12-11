import { useEffect, useState } from 'react';
import { isoDate } from '../domain/date';
import { fiscalYear, paidLeaveRemaining } from '../domain/leave';
import { store } from '../data/store';
import type { TemplateKind } from '../data/protocol';
import { useAppState } from './App';
import { Dialog } from './Dialog';

type TemplateState = 'checking' | 'yes' | 'no' | 'unknown';
const TEMPLATES: [TemplateKind, string][] = [['timesheet', '勤務表'], ['leave', '休暇届']];
const STATE_LABEL: Record<TemplateState, string> = { checking: '確認中…', yes: '✓ 登録済み', no: '未登録', unknown: '確認できません' };

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const { settings, days } = useAppState();
  const year = String(fiscalYear(isoDate(new Date())));
  const [name, setName] = useState(settings.name);
  const [baseDate, setBaseDate] = useState(settings.paidLeave?.baseDate ?? `${year}-04-01`);
  const [paidDays, setPaidDays] = useState(settings.paidLeave ? String(settings.paidLeave.days) : '');
  const [nextNo, setNextNo] = useState(String(settings.nextLeaveNumber[year] ?? 1));
  const [status, setStatus] = useState('');
  const [tpl, setTpl] = useState<Record<TemplateKind, TemplateState>>({ timesheet: 'checking', leave: 'checking' });

  // サーバーにテンプレートがあるかを見て、登録済みかどうかを出す
  useEffect(() => {
    for (const [kind] of TEMPLATES) {
      store.getTemplate(kind).then(
        (bytes) => setTpl((t) => ({ ...t, [kind]: bytes ? 'yes' : 'no' })),
        () => setTpl((t) => ({ ...t, [kind]: 'unknown' })),
      );
    }
  }, []);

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
      setTpl((t) => ({ ...t, [kind]: 'yes' }));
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
      {TEMPLATES.map(([kind, label]) => (
        <div key={kind} className="form-item tpl-row">
          <span>{label}</span>
          <span className={`tpl-state ${tpl[kind]}`}>{STATE_LABEL[tpl[kind]]}</span>
          {/* ファイル選択の欄は「選択されていません」と出て紛らわしいので、ボタンの見た目にする */}
          <label className="btn-file">
            {tpl[kind] === 'yes' ? '差し替える' : '登録する'}
            <input type="file" accept=".xls" hidden onChange={(e) => { void upload(kind, e.target.files?.[0]); e.target.value = ''; }} />
          </label>
        </div>
      ))}
      <p className="note">{status || '前に提出したファイルをそのまま登録すればOK。中身は書き出すときに上書きされるよ'}</p>

      <button className="btn-primary" onClick={save}>保存する</button>
      <button className="btn-close" onClick={onClose}>閉じる</button>
    </Dialog>
  );
}
