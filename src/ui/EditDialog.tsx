import { useMemo, useState } from 'react';
import { holidayName } from '../domain/calendar';
import { formatMinutes, parseIsoDate, parseTime, toTimeInput } from '../domain/date';
import { workTime, type WorkTime } from '../domain/rules';
import type { Day, IsoDate, Manual, Off } from '../domain/types';
import { store } from '../data/store';
import { useAppState } from './App';
import { Dialog } from './Dialog';

type OffKind = Off['kind'] | 'none';
const OFF_LABELS: [OffKind, string][] = [
  ['none', 'なし'], ['paid', '有給'], ['special', '特別休暇'], ['compensatory', '代休'],
];
const PLACES = ['出社', '在宅'];
const PAID_REASONS = ['私用のため', '病欠'];
const MANUAL_FIELDS: [keyof WorkTime, string][] = [['break', '休憩'], ['inHours', '時間内'], ['overtime', '時間外'], ['night', '深夜']];

/** 日付をタップしたときの編集画面 */
export function EditDialog({ date, onClose }: { date: IsoDate; onClose: () => void }) {
  const { days } = useAppState();
  const initial = days[date] ?? {};
  const [offKind, setOffKind] = useState<OffKind>(initial.off?.kind ?? 'none');
  const [part, setPart] = useState(initial.off?.kind === 'paid' ? initial.off.part : 'full');
  const [offText, setOffText] = useState(
    initial.off?.kind === 'paid' ? initial.off.reason : initial.off?.kind === 'special' ? initial.off.name : '',
  );
  const [place, setPlace] = useState(initial.place ?? '');
  const [start, setStart] = useState(initial.start !== undefined ? toTimeInput(initial.start) : '');
  const [end, setEnd] = useState(initial.end !== undefined ? toTimeInput(initial.end) : '');
  const [useManual, setUseManual] = useState(!!initial.manual);
  const [manual, setManual] = useState<Record<keyof WorkTime, string>>(() => {
    const w = workTime(initial);
    return Object.fromEntries(MANUAL_FIELDS.map(([k]) => [k, formatMinutes(initial.manual?.[k] ?? w?.[k] ?? 0)])) as Record<keyof WorkTime, string>;
  });
  const [note, setNote] = useState(initial.note ?? '');

  // 特別休暇の名前は、過去に使ったものを候補に出す
  const usedNames = useMemo(() => {
    const names = new Set<string>();
    for (const d of Object.values(days)) if (d.off?.kind === 'special') names.add(d.off.name);
    return [...names].filter(Boolean);
  }, [days]);

  // 時間を入れるのは、休みなしの日と半休の日だけ
  const worksThatDay = offKind === 'none' || (offKind === 'paid' && part !== 'full');

  const build = (): Day => {
    const s = parseTime(start);
    const e0 = parseTime(end);
    // 退出が出勤より前なら、次の日まで働いたとみなす（13:00〜1:30 → 25:30）
    const e = e0 === undefined ? undefined : s !== undefined && e0 < s ? e0 + 1440 : e0;
    const off: Off | undefined =
      offKind === 'paid' ? { kind: 'paid', part, reason: offText.trim() || '私用のため' }
      : offKind === 'special' ? { kind: 'special', name: offText.trim() || '特別休暇' }
      : offKind === 'compensatory' ? { kind: 'compensatory' }
      : undefined;
    const m: Manual | undefined = useManual
      ? Object.fromEntries(MANUAL_FIELDS.map(([k]) => [k, parseTime(manual[k]) ?? 0]))
      : undefined;
    const day: Day = worksThatDay
      ? { start: s, end: e, place: place.trim() || undefined, off, manual: m, note: note.trim() || undefined }
      : { off, note: note.trim() || undefined }; // 丸 1 日休む日は、前に入れた時刻を残さない
    // undefined の項目は保存しない
    return Object.fromEntries(Object.entries(day).filter(([, v]) => v !== undefined)) as Day;
  };

  const preview = workTime(build());

  /** 手入力に切り替えたら、いまの計算結果を最初の値にする */
  const toggleManual = (on: boolean) => {
    if (on && preview) setManual(Object.fromEntries(MANUAL_FIELDS.map(([k]) => [k, formatMinutes(preview[k])])) as Record<keyof WorkTime, string>);
    setUseManual(on);
  };
  const save = () => {
    const day = build();
    store.saveDay(date, Object.keys(day).length ? day : undefined);
    onClose();
  };
  const remove = () => {
    if (!confirm('この日の記録を消しますか？')) return;
    store.saveDay(date, undefined);
    onClose();
  };

  const d = parseIsoDate(date);
  const title = `${d.getMonth() + 1}月${d.getDate()}日（${'日月火水木金土'[d.getDay()]}）${holidayName(date) ? ` ${holidayName(date)}` : ''}`;

  return (
    <Dialog title={title} onClose={onClose}>
      <div className="form-item">
        <span className="lbl">休み</span>
        <div className="segmented">
          {OFF_LABELS.map(([k, label]) => (
            <button key={k} type="button" aria-pressed={offKind === k} onClick={() => { setOffKind(k); setOffText(k === 'paid' ? '私用のため' : ''); }}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {offKind === 'paid' && (
        <div className="form-item">
          <div className="segmented" style={{ marginBottom: 8 }}>
            {(['full', 'am', 'pm'] as const).map((p) => (
              <button key={p} type="button" aria-pressed={part === p} onClick={() => setPart(p)}>
                {p === 'full' ? '全日' : p === 'am' ? '午前休' : '午後休'}
              </button>
            ))}
          </div>
          <label className="lbl" htmlFor="offText">事由（休暇届に書く）</label>
          <input id="offText" type="text" list="paid-reasons" value={offText} onChange={(e) => setOffText(e.target.value)} />
          <datalist id="paid-reasons">{PAID_REASONS.map((r) => <option key={r} value={r} />)}</datalist>
        </div>
      )}
      {offKind === 'special' && (
        <div className="form-item">
          <label className="lbl" htmlFor="offText">名前（備考に出る）</label>
          <input id="offText" type="text" list="off-names" placeholder="夏季休暇など"
            value={offText} onChange={(e) => setOffText(e.target.value)} />
          <datalist id="off-names">{usedNames.map((n) => <option key={n} value={n} />)}</datalist>
        </div>
      )}

      {worksThatDay && (
        <>
          <div className="form-item">
            <label className="lbl" htmlFor="place">勤務場所</label>
            <input id="place" type="text" list="places" placeholder="出社、在宅など" value={place} onChange={(e) => setPlace(e.target.value)} />
            <datalist id="places">{PLACES.map((p) => <option key={p} value={p} />)}</datalist>
          </div>
          <div className="form-item row">
            <div>
              <label className="lbl" htmlFor="start">出勤</label>
              <input id="start" type="time" value={start} onChange={(e) => setStart(e.target.value)} />
            </div>
            <div>
              <label className="lbl" htmlFor="end">退出</label>
              <input id="end" type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
            </div>
          </div>

          <div className="form-item">
            <label className="check" style={{ marginBottom: 8 }}>
              <input type="checkbox" checked={useManual} onChange={(e) => toggleManual(e.target.checked)} />
              手入力
            </label>
            <div className="calc">
              {MANUAL_FIELDS.map(([k, label]) => (
                <div key={k}>
                  <div className="lbl">{label}</div>
                  {/* 手入力のオン・オフで高さが変わらないように、いつも同じ入力欄を使う */}
                  <input type="text" inputMode="numeric" aria-label={label} readOnly={!useManual}
                    value={useManual ? manual[k] : preview ? formatMinutes(preview[k]) : '-'}
                    onChange={(e) => setManual({ ...manual, [k]: e.target.value })} />
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      <div className="form-item">
        <label className="lbl" htmlFor="note">備考</label>
        <input id="note" type="text" placeholder="リリース作業など" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>

      <button className="btn-primary" onClick={save}>保存する</button>
      {days[date] && <button className="btn-delete" onClick={remove}>この日の記録を消す</button>}
      <button className="btn-close" onClick={onClose}>閉じる</button>
    </Dialog>
  );
}
