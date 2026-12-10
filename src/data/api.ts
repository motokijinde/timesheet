import { GAS_URL } from '../config';
import type { Day, IsoDate, Settings } from '../domain/types';
import type { ErrorCode, Request, ResponseMap, TemplateKind } from './protocol';

export class ApiError extends Error {
  constructor(readonly code: ErrorCode | 'network') {
    super(code);
  }
}

const TIMEOUT_MS = 30_000; // GAS は起き抜けに 10 秒以上かかることがある

type Op = Request['op'];
type Body<K extends Op> = Omit<Extract<Request, { op: K }>, 'op' | 'session'>;

/** サーバーとのやりとり。GAS とお試し用の 2 種類がある */
export interface Api {
  login(idToken: string): Promise<{ session: string; email: string }>;
  call<K extends Exclude<Op, 'login'>>(session: string, op: K, body: Body<K>): Promise<ResponseMap[K]>;
}

const gasApi: Api = {
  async login(idToken) {
    return post<'login'>({ op: 'login', idToken });
  },
  async call(session, op, body) {
    return post<typeof op>({ op, session, ...body } as Request);
  },
};

async function post<K extends Op>(req: Request): Promise<ResponseMap[K]> {
  let res: globalThis.Response;
  try {
    // text/plain にすると CORS の事前確認が飛ばない（GAS はそれに答えられない）
    res = await fetch(GAS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(req),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new ApiError('network');
  }
  if (!res.ok) throw new ApiError('server-error');
  const json = (await res.json().catch(() => null)) as ({ ok: boolean; error?: ErrorCode } & ResponseMap[K]) | null;
  if (!json) throw new ApiError('server-error');
  if (!json.ok) throw new ApiError(json.error ?? 'server-error');
  return json;
}

/** 手元確認用：localStorage をサーバーの代わりにする */
const mockApi: Api = (() => {
  const KEY = 'mock-server';
  type Db = { days: Record<IsoDate, Day>; settings: Settings | null; templates: Partial<Record<TemplateKind, string>> };
  const read = (): Db => JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? { days: {}, settings: null, templates: {} };
  const write = (db: Db) => localStorage.setItem(KEY, JSON.stringify(db));
  const wait = () => new Promise((r) => setTimeout(r, 300));
  return {
    async login() {
      await wait();
      return { session: 'mock', email: 'you@example.com' };
    },
    async call(_session, op, body) {
      await wait();
      const db = read();
      const b = body as Record<string, unknown>;
      switch (op) {
        case 'load':
          return { days: db.days, settings: db.settings } as never;
        case 'save':
          for (const [d, v] of Object.entries(b.days as Record<IsoDate, Day | null>)) {
            if (v) db.days[d] = v;
            else delete db.days[d];
          }
          if (b.settings) db.settings = b.settings as Settings;
          write(db);
          return {} as never;
        case 'getTemplate':
          return { base64: db.templates[b.kind as TemplateKind] ?? null } as never;
        case 'putTemplate':
          db.templates[b.kind as TemplateKind] = b.base64 as string;
          write(db);
          return {} as never;
        default:
          return {} as never;
      }
    },
  };
})();

export const isMock = !GAS_URL;
export const api: Api = isMock ? mockApi : gasApi;
