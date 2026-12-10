import { useEffect, useRef, useState } from 'react';
import { GOOGLE_CLIENT_ID } from '../config';
import { isMock } from '../data/api';
import { store } from '../data/store';

interface GoogleId {
  accounts: {
    id: {
      initialize(o: { client_id: string; callback: (r: { credential: string }) => void }): void;
      renderButton(el: HTMLElement, o: Record<string, string>): void;
    };
  };
}
declare global {
  interface Window { google?: GoogleId }
}

const GSI_SRC = 'https://accounts.google.com/gsi/client';

const loadGsi = () =>
  new Promise<GoogleId>((resolve, reject) => {
    if (window.google) return resolve(window.google);
    const s = Object.assign(document.createElement('script'), { src: GSI_SRC, async: true });
    s.onload = () => resolve(window.google!);
    s.onerror = reject;
    document.head.append(s);
  });

export function LoginScreen() {
  const button = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');

  const login = async (idToken: string) => {
    setError('');
    try {
      await store.login(idToken);
    } catch {
      setError('ログインできませんでした。許可されたアカウントか確認してください');
    }
  };

  useEffect(() => {
    if (isMock) return;
    loadGsi()
      .then((google) => {
        google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: (r) => void login(r.credential) });
        google.accounts.id.renderButton(button.current!, { theme: 'outline', size: 'large', text: 'signin_with', locale: 'ja' });
      })
      .catch(() => setError('Google のログインを読み込めませんでした'));
  }, []);

  return (
    <div className="card login">
      <h2>勤務報告ポチるだけ</h2>
      {isMock ? (
        <button className="btn-primary" onClick={() => void login('mock')}>お試しでログイン</button>
      ) : (
        <div className="gsi" ref={button} />
      )}
      <p className={`msg ${error ? 'error' : ''}`}>{error}</p>
    </div>
  );
}
