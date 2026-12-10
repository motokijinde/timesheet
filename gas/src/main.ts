/**
 * 勤務報告ポチるだけ - GAS（Web アプリ）
 * 画面からの POST を受けて、ログイン・読み書きをする。シートを作ることがあるので、読み書きともロックを取って 1 つずつ。
 */
import type { Request, Response, ResponseMap } from '../../src/data/protocol';
import { login, logout, Unauthorized, verifySession } from './auth';
import { readDays, readSettings, readTemplate, writeDays, writeSettings, writeTemplate } from './storage';

type Result = Response<keyof ResponseMap>;

const json = (body: Result) => ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);

const withLock = <T>(fn: () => T): T => {
  const lock = LockService.getScriptLock();
  lock.waitLock(20_000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
};

const handle = (req: Request): Result => {
  if (req.op === 'login') return { ok: true, ...withLock(() => login(req.idToken)) };
  verifySession(req.session);
  switch (req.op) {
    case 'logout':
      withLock(() => logout(req.session));
      return { ok: true };
    case 'load':
      // 初回はここでスプレッドシートを作るので、読み込みもロックを取る（同時に 2 つ作られないように）
      return { ok: true, ...withLock(() => ({ days: readDays(), settings: readSettings() })) };
    case 'save':
      withLock(() => {
        writeDays(req.days);
        if (req.settings) writeSettings(req.settings);
      });
      return { ok: true };
    case 'getTemplate':
      return { ok: true, base64: withLock(() => readTemplate(req.kind)) };
    case 'putTemplate':
      withLock(() => writeTemplate(req.kind, req.base64));
      return { ok: true };
  }
};

// GAS が呼ぶ入口。GAS はトップレベルの関数を探すので export せずに置く
function doPost(e: GoogleAppsScript.Events.DoPost) {
  let req: Request;
  try {
    req = JSON.parse(e.postData.contents) as Request;
  } catch {
    return json({ ok: false, error: 'bad-request' });
  }
  try {
    return json(handle(req));
  } catch (err) {
    if (err instanceof Unauthorized) return json({ ok: false, error: 'unauthorized' });
    console.error(err);
    return json({ ok: false, error: 'server-error' });
  }
}

// ビルドで消されないように参照しておく
Object.assign(globalThis, { doPost });
