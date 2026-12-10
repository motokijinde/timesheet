import { holidayName } from '../domain/calendar';
import { datesOfMonth, formatMinutes, isoDate, parseIsoDate } from '../domain/date';
import type { Day, IsoDate } from '../domain/types';
import { useAppState } from './App';

const WEEK = ['日', '月', '火', '水', '木', '金', '土'];

interface Props {
  year: number;
  month: number;
  onSelect: (date: IsoDate) => void;
}

export function Calendar({ year, month, onSelect }: Props) {
  const { days, pending, sync } = useAppState();
  const dates = datesOfMonth(year, month);
  const lead = parseIsoDate(dates[0]).getDay();
  const today = isoDate(new Date());

  return (
    <div className="calendar">
      {WEEK.map((w, i) => (
        <div key={w} className={`day-header ${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}`}>{w}</div>
      ))}
      {Array.from({ length: lead }, (_, i) => <div key={`lead-${i}`} />)}
      {dates.map((date) => {
        const day = days[date];
        const dow = parseIsoDate(date).getDay();
        // 日曜・祝日は赤、ふつうの土曜は青
        const red = dow === 0 || holidayName(date) !== undefined;
        const cls = ['day', red ? 'rest' : dow === 6 ? 'sat' : '', date === today ? 'today' : ''].join(' ');
        return (
          <button key={date} className={cls} onClick={() => onSelect(date)} aria-label={date}>
            <div className="day-num">
              {Number(date.slice(8))}
              {day?.manual && <span className="mark" title="手で入力した日">✎</span>}
            </div>
            {holidayName(date) && <div className="holiday-lbl">{holidayName(date)}</div>}
            {day && <Entries day={day} />}
            {pending.has(date) && <span className={`sync-dot ${sync === 'error' ? 'error' : ''}`} title={sync === 'error' ? '未送信' : '送信待ち'} />}
          </button>
        );
      })}
    </div>
  );
}

function Entries({ day }: { day: Day }) {
  const { off } = day;
  return (
    <>
      {off?.kind === 'paid' && (
        <div className={`entry ${off.part === 'full' ? 'entry-off' : 'entry-half'}`}>
          {off.part === 'full' ? '有給' : off.part === 'am' ? '午前休' : '午後休'}
        </div>
      )}
      {off?.kind === 'special' && <div className="entry entry-off">{off.name || '特別休暇'}</div>}
      {off?.kind === 'compensatory' && <div className="entry entry-sub">代休</div>}
      {day.place && <div className="entry entry-place">{day.place}</div>}
      {day.start !== undefined && <div className="entry entry-start"><span className="ico">{'▶\uFE0E'}</span>{formatMinutes(day.start)}</div>}
      {day.end !== undefined && <div className="entry entry-end"><span className="ico">{'■\uFE0E'}</span>{formatMinutes(day.end)}</div>}
    </>
  );
}
