/**
 * ログイン。
 * 画面から届いた Google の ID トークンを Google に確かめてもらい、
 * 許可したメールアドレスなら長持ちするセッション（合言葉）を発行する。
 * ID トークンは 1 時間で切れるので、毎回 Google ログインしなくて済むようにしている。
 */
const SESSION_DAYS = 180;
const SESSION_PREFIX = 'session:';

const props = () => PropertiesService.getScriptProperties();

const requireProp = (name: string): string => {
  const v = props().getProperty(name);
  if (!v) throw new Error(`スクリプト プロパティ ${name} が設定されていません`);
  return v;
};

/** セッションは保存時にハッシュにする（プロパティを見られても使えないように） */
const hash = (token: string): string =>
  Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token, Utilities.Charset.UTF_8));

export class Unauthorized extends Error {}

interface TokenInfo { aud?: string; iss?: string; email?: string; email_verified?: string }

export const login = (idToken: string): { session: string; email: string } => {
  const res = UrlFetchApp.fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`, { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Unauthorized();
  const info = JSON.parse(res.getContentText()) as TokenInfo;

  const allowed = requireProp('ALLOWED_EMAILS').split(',').map((s) => s.trim().toLowerCase());
  const email = (info.email ?? '').toLowerCase();
  const valid =
    info.aud === requireProp('GOOGLE_CLIENT_ID') &&
    (info.iss === 'accounts.google.com' || info.iss === 'https://accounts.google.com') &&
    info.email_verified === 'true' &&
    allowed.includes(email);
  if (!valid) throw new Unauthorized();

  const session = Utilities.getUuid() + Utilities.getUuid();
  const expires = Date.now() + SESSION_DAYS * 86_400_000;
  props().setProperty(SESSION_PREFIX + hash(session), JSON.stringify({ email, expires }));
  removeExpiredSessions();
  return { session, email };
};

/** セッションを確かめる。だめなら Unauthorized を投げる */
export const verifySession = (session: string): void => {
  const raw = session ? props().getProperty(SESSION_PREFIX + hash(session)) : null;
  if (!raw || (JSON.parse(raw) as { expires: number }).expires < Date.now()) throw new Unauthorized();
};

export const logout = (session: string): void => {
  props().deleteProperty(SESSION_PREFIX + hash(session));
};

const removeExpiredSessions = () => {
  const all = props().getProperties();
  for (const [k, v] of Object.entries(all)) {
    if (k.startsWith(SESSION_PREFIX) && (JSON.parse(v) as { expires: number }).expires < Date.now()) props().deleteProperty(k);
  }
};
