/**
 * 古い Excel 形式（.xls = BIFF8）の 1 枚目のシートの、指定したセルの値だけを書き換える。
 *
 * テンプレートの罫線・書式・数式・図形はそのまま残す。
 * 書き換えたい「セルの記録」だけを差し替えて、ずれたファイル内の位置情報
 * （BOUNDSHEET / INDEX / DBCELL）を付け直す。
 * 位置情報は「元のファイルでどの記録を指していたか」を突き止めて付け替えるので、
 * Excel 独自の細かい書き方もそのまま引き継げる。
 */

/** 書き込む値。null はセルを空にする */
export type CellValue = number | string | null;

/** 'C9' のような番地 → 値 */
export type CellValues = Record<string, CellValue>;

const R = {
  FORMULA: 0x0006, EOF: 0x000a, DEFCOLWIDTH: 0x0055, BOUNDSHEET: 0x0085, MULRK: 0x00bd, MULBLANK: 0x00be,
  DBCELL: 0x00d7, LABELSST: 0x00fd, BLANK: 0x0201, NUMBER: 0x0203, LABEL: 0x0204, BOOLERR: 0x0205,
  STRING: 0x0207, INDEX: 0x020b, RK: 0x027e, SHRFMLA: 0x04bc, BOF: 0x0809,
} as const;
const CELL_IDS = new Set<number>([R.FORMULA, R.BLANK, R.NUMBER, R.LABEL, R.RK, R.LABELSST, R.BOOLERR]);

interface Rec { id: number; body: Uint8Array }

const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const u16 = (b: Uint8Array, o: number) => view(b).getUint16(o, true);
const u32 = (b: Uint8Array, o: number) => view(b).getUint32(o, true);
const key = (row: number, col: number) => `${row},${col}`;

/** 'C9' → 0 始まりの [行, 列] */
export const parseAddress = (a1: string): [number, number] => {
  const m = /^([A-Z]+)(\d+)$/.exec(a1);
  if (!m) throw new Error(`セル番地が変です: ${a1}`);
  const col = [...m[1]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
  return [Number(m[2]) - 1, col];
};

const parse = (stream: Uint8Array): Rec[] => {
  const recs: Rec[] = [];
  for (let i = 0; i + 4 <= stream.length;) {
    const len = u16(stream, i + 2);
    recs.push({ id: u16(stream, i), body: stream.subarray(i + 4, i + 4 + len) });
    i += 4 + len;
  }
  return recs;
};

const serialize = (recs: Rec[]): Uint8Array => {
  const out = new Uint8Array(recs.reduce((n, r) => n + 4 + r.body.length, 0));
  const dv = view(out);
  let p = 0;
  for (const r of recs) {
    dv.setUint16(p, r.id, true);
    dv.setUint16(p + 2, r.body.length, true);
    out.set(r.body, p + 4);
    p += 4 + r.body.length;
  }
  return out;
};

const positions = (recs: Rec[]) => {
  const pos: number[] = [];
  let p = 0;
  for (const r of recs) { pos.push(p); p += 4 + r.body.length; }
  return pos;
};

const cellHeader = (row: number, col: number, xf: number, size: number) => {
  const b = new Uint8Array(size);
  const dv = view(b);
  dv.setUint16(0, row, true); dv.setUint16(2, col, true); dv.setUint16(4, xf, true);
  return { b, dv };
};

const makeCell = (row: number, col: number, xf: number, v: CellValue): Rec => {
  if (v === null || v === '') return { id: R.BLANK, body: cellHeader(row, col, xf, 6).b };
  if (typeof v === 'number') {
    const { b, dv } = cellHeader(row, col, xf, 14);
    dv.setFloat64(6, v, true);
    return { id: R.NUMBER, body: b };
  }
  // LABEL（文字列を共有文字列表を使わずに直接持つ記録）。Excel はこれを読める
  const { b, dv } = cellHeader(row, col, xf, 9 + v.length * 2);
  dv.setUint16(6, v.length, true);
  b[8] = 1; // UTF-16LE
  for (let i = 0; i < v.length; i++) dv.setUint16(9 + i * 2, v.charCodeAt(i), true);
  return { id: R.LABEL, body: b };
};

/** MULRK / MULBLANK（同じ行の連続セルをまとめた記録）を 1 セルずつにばらす */
const splitMulti = (r: Rec): Rec[] => {
  const b = r.body, row = u16(b, 0), first = u16(b, 2), last = u16(b, b.length - 2);
  return Array.from({ length: last - first + 1 }, (_, i) => {
    const col = first + i;
    if (r.id === R.MULRK) {
      const { b: nb } = cellHeader(row, col, 0, 10);
      nb.set(b.subarray(4 + i * 6, 10 + i * 6), 4); // xf + RK 値
      return { id: R.RK, body: nb };
    }
    return { id: R.BLANK, body: cellHeader(row, col, u16(b, 4 + i * 2), 6).b };
  });
};

const cellsOf = (r: Rec): Rec[] => (r.id === R.MULRK || r.id === R.MULBLANK ? splitMulti(r) : [r]);

/** Workbook ストリームの 1 枚目のシートのセルを書き換える */
export const patchFirstSheet = (stream: Uint8Array, values: CellValues): Uint8Array => {
  const targets = new Map<string, CellValue>();
  for (const [a1, v] of Object.entries(values)) targets.set(key(...parseAddress(a1)), v);
  const remaining = new Set(targets.keys());

  const recs = parse(stream);
  // 先頭はブック全体の設定、その次の BOF〜EOF が 1 枚目のシート
  const bofs = recs.flatMap((r, i) => (r.id === R.BOF ? [i] : []));
  const s0 = bofs[1];
  const e0 = recs.findIndex((r, i) => i > s0 && r.id === R.EOF);

  const out: Rec[] = [];
  const newIndexOf = new Map<number, number>();
  for (let i = s0; i <= e0; i++) {
    const r = recs[i];
    newIndexOf.set(i, s0 + out.length);

    if (r.id === R.SHRFMLA) {
      // 共有数式。範囲のセルを全部書き換えたなら、もう要らない
      const b = r.body, cells: string[] = [];
      for (let row = u16(b, 0); row <= u16(b, 2); row++) for (let col = b[4]; col <= b[5]; col++) cells.push(key(row, col));
      const hit = cells.filter((k) => targets.has(k)).length;
      if (hit === cells.length) continue;
      if (hit > 0) throw new Error('共有数式の一部だけを書き換えることはできません');
      out.push(r);
      continue;
    }

    const touches = cellsOf(r).some((c) => CELL_IDS.has(c.id) && targets.has(key(u16(c.body, 0), u16(c.body, 2))));
    if (!touches) {
      out.push(r.id === R.FORMULA ? alwaysRecalc(r) : r);
      continue;
    }
    for (const c of cellsOf(r)) {
      const k = key(u16(c.body, 0), u16(c.body, 2));
      if (!targets.has(k)) { out.push(c); continue; }
      out.push(makeCell(u16(c.body, 0), u16(c.body, 2), u16(c.body, 4), targets.get(k)!));
      remaining.delete(k);
    }
    // 書き換えた数式の文字列結果（STRING 記録）は捨てる
    if (r.id === R.FORMULA && recs[i + 1]?.id === R.STRING) newIndexOf.set(++i, s0 + out.length);
  }
  if (remaining.size) throw new Error(`テンプレートに無いセルがあります: ${[...remaining].join(' ')}`);

  const shift = out.length - (e0 - s0 + 1);
  const all = [...recs.slice(0, s0), ...out, ...recs.slice(e0 + 1)];
  const mapIndex = (i: number) => (i < s0 ? i : i > e0 ? i + shift : newIndexOf.get(i)!);
  fixOffsets(recs, all, mapIndex);
  return serialize(all);
};

/** 数式に「開いたら必ず再計算」の印を付ける（書き換えた値で合計などを出し直させる） */
const alwaysRecalc = (r: Rec): Rec => {
  const body = r.body.slice();
  view(body).setUint16(14, u16(body, 14) | 0x0001, true);
  return { id: r.id, body };
};

/** BOUNDSHEET / INDEX / DBCELL の位置情報を、新しい並びに合わせて付け直す */
const fixOffsets = (orig: Rec[], all: Rec[], mapIndex: (i: number) => number) => {
  const op = positions(orig), np = positions(all);
  const indexAt = new Map(op.map((p, i) => [p, i]));
  const moved = (origPos: number) => {
    const i = indexAt.get(origPos);
    if (i === undefined) throw new Error(`記録の境目ではない位置を指しています: ${origPos}`);
    return np[mapIndex(i)];
  };

  orig.forEach((r, i) => {
    const target = all[mapIndex(i)];
    if (target?.id !== r.id) return; // 捨てた記録
    if (r.id === R.BOUNDSHEET || r.id === R.INDEX) {
      const b = r.body.slice(), dv = view(b);
      const slots = r.id === R.BOUNDSHEET ? [0] : [12, ...Array.from({ length: (b.length - 16) / 4 }, (_, k) => 16 + k * 4)];
      for (const o of slots) { const v = dv.getUint32(o, true); if (v) dv.setUint32(o, moved(v), true); }
      target.body = b;
    } else if (r.id === R.DBCELL) {
      const b = r.body.slice(), dv = view(b);
      const firstRow = op[i] - u32(b, 0);
      dv.setUint32(0, np[mapIndex(i)] - moved(firstRow), true);
      // 各行の最初のセルまでの距離。2 つ目の ROW 記録の先頭が起点
      let oCur = firstRow + 20, nCur = moved(firstRow) + 20;
      for (let o = 4; o < b.length; o += 2) {
        const d = dv.getUint16(o, true);
        if (!d) continue;
        oCur += d;
        const nNext = moved(oCur);
        dv.setUint16(o, nNext - nCur, true);
        nCur = nNext;
      }
      target.body = b;
    }
  });
};
