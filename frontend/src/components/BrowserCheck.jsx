import React, { useEffect, useRef, useState } from 'react';

const endpoint = '/api/verification';

export default function BrowserCheck({ children }) {
  const widget = useRef(null);
  const [state, setState] = useState('checking');

  useEffect(() => {
    let stopped = false;
    let id;
    const script = document.createElement('script');
    const fail = () => { if (!stopped) setState(s => s === 'checking' ? 'failed' : s); };
    const ready = () => { if (!stopped) setState('ready'); };
    const timer = setTimeout(fail, 90000);
    const expired = () => setState('expired');
    window.addEventListener('verification-expired', expired);

    async function verify(token) {
      try {
        const result = await fetch(endpoint, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token })
        });
        if (!result.ok) return fail();
        const check = await fetch(endpoint);
        if (check.ok && (await check.json()).verified) ready();
        else fail();
      } catch { fail(); }
    }

    async function start() {
      const response = await fetch(endpoint);
      if (!response.ok) return fail();
      const { verified, sitekey } = await response.json();
      if (stopped) return;
      if (verified) return ready();
      if (!sitekey) return fail();
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.onerror = fail;
      script.onload = () => {
        if (stopped) return;
        try {
          id = window.turnstile.render(widget.current, {
            sitekey, action: 'spa_access', callback: verify,
            'error-callback': fail, 'expired-callback': fail
          });
        } catch { fail(); }
      };
      document.head.appendChild(script);
    }
    start().catch(fail);
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener('verification-expired', expired);
      if (id != null) window.turnstile.remove(id);
      script.remove();
    };
  }, []);

  if (state === 'ready') return children;
  return <main style={{ margin: '15vh auto', textAlign: 'center', color: 'white' }}>
    <h1>Spa access</h1>
    <p role="status">{state === 'checking' ? 'Checking your browser…' :
      state === 'expired' ? 'Your browser check expired.' : 'Could not verify your browser.'}</p>
    <div ref={widget} />
    {state !== 'checking' && <button className="btn-primary" onClick={() => location.reload()}>Check again</button>}
  </main>;
}
