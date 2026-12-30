import React, { useEffect, useRef, useState } from 'react';
import api, { getSpaSessionStatus } from '../services/spaAPI';

const endpoint = '/api/networks';

export function NetworkGate({ unavailable, onAllowed }) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [checking, setChecking] = useState(false);
  const check = useRef(null);

  useEffect(() => {
    let stopped = false;
    let pending = false;
    let timer;
    let attempts = 0;
    async function retry(manual = false) {
      if (stopped || pending || document.hidden) return;
      clearTimeout(timer);
      pending = true;
      if (manual) setChecking(true);
      try {
        // This read checks the current network without starting a session.
        const session = await getSpaSessionStatus();
        if (!stopped && typeof session?.active === 'boolean') {
          stopped = true;
          onAllowed(session.active);
        }
      } catch (error) {
        if (stopped) return;
        if (error.response?.status === 401) {
          stopped = true;
          window.location.reload();
        } else if (manual) {
          setMessage(error.response?.data?.error === 'wifi_required'
            ? 'This connection is still unrecognized. We’ll keep checking.'
            : 'Could not check access yet. We’ll try again.');
        }
      } finally {
        pending = false;
        if (!stopped) {
          setChecking(false);
          timer = setTimeout(retry, ++attempts < 12 ? 10000 : 30000);
        }
      }
    }
    check.current = () => retry(true);
    const resume = () => retry();
    const connection = navigator.connection;
    window.addEventListener('online', resume);
    window.addEventListener('pageshow', resume);
    document.addEventListener('visibilitychange', resume);
    connection?.addEventListener('change', resume);
    // Safari may stay online throughout a network handoff.
    timer = setTimeout(retry, 5000);
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener('online', resume);
      window.removeEventListener('pageshow', resume);
      document.removeEventListener('visibilitychange', resume);
      connection?.removeEventListener('change', resume);
    };
  }, [onAllowed]);

  async function request() {
    setBusy(true);
    try {
      await api.post(endpoint + '/request');
      setSent(true);
      setMessage('Request sent. This page will update when your host approves.');
    } catch (error) {
      setMessage(error.response?.status === 409 ? 'Your connection changed. Tap Check access.'
        : 'Please wait a few minutes and try again, or contact your host.');
    } finally { setBusy(false); }
  }
  return <main className="app"><section className="card wifi-card">
    <p className="eyebrow">Spa control</p>
    <h1>{unavailable ? 'Unable to check access' : 'Connect to the property Wi-Fi'}</h1>
    {!unavailable && <>
      <p>This page checks automatically when you reconnect. Already on the property Wi-Fi? If access stays blocked, request approval from your host.</p>
      <button className="btn-primary" disabled={sent || busy} onClick={request}>
        {sent ? 'Request sent' : busy ? 'Sending…' : 'Request access'}
      </button>
    </>}
    {message && <p role="status">{message}</p>}
    <button className="btn-action" disabled={checking} onClick={() => check.current?.()}>{checking ? 'Checking…' : 'Check access'}</button>
  </section></main>;
}

export default function Networks() {
  const [state, setState] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function load() {
    try {
      const result = await api.get(endpoint);
      setState(result.data);
      setError('');
    } catch (err) {
      setState(null);
      setError(err.response?.data?.error === 'storage_missing'
        ? 'Set up Upstash Redis in Render to enable Wi-Fi restrictions.'
        : 'Unable to load networks. Try refreshing.');
    }
  }
  useEffect(() => { load(); }, []);
  async function update(action, details, prompt) {
    if (prompt && !window.confirm(prompt)) return;
    setBusy(true);
    try {
      await api.post(endpoint, {action, ...details});
      await load();
    } catch {
      setError('Could not save. Refresh and check whether the request expired or the network changed.');
    } finally { setBusy(false); }
  }
  const { enabled, current, saved, pending, matched } = state || {};
  return <section className="card glass-card wifi-card">
    <div className="control-header"><h2>Guest Wi-Fi</h2>
      <button className="btn-action" disabled={busy} onClick={load}>Refresh</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {state && <>
      <p><strong>{enabled ? 'Restricted to saved networks' : 'Restrictions off'}</strong> · Admin access works anywhere.</p>
      {pending.map(({address,time}) => {
        const slot = address.includes(':') ? 'Redding6' : 'Redding4';
        const at = new Date(time).toLocaleTimeString('en-US', {hour:'numeric',minute:'2-digit',timeZone:'America/Los_Angeles'});
        return <div key={address} className="wifi-request">
          <h3>Access requested · {at} PT</h3>
          <p>{address}</p>
          <p>Confirm the guest is at the property. Requests expire after one hour.</p>
          <div className="wifi-actions">
            <button className="btn-primary" disabled={busy} onClick={() => update('approve',{expected:address,time},
              'Allow everyone on ' + address + ' with the guest link until removed?' +
              (saved[slot] ? ' This replaces ' + saved[slot] + ' for Redding.' : ' This saves it for Redding.'))}>Approve for Redding</button>
            <button className="btn-action" disabled={busy} onClick={() => update('dismiss',{expected:address,time})}>Dismiss</button>
          </div>
        </div>;
      })}
      <h3>Current network</h3>
      <p>{current || 'No public network detected'} {matched && '· Saved'}</p>
      <p className="muted">Use the actual Wi-Fi with VPN and Private Relay off. Each location can have one IPv4 address and one IPv6 /64 network.</p>
      <div className="wifi-actions">
        {['Alamo','Redding'].map(location => <button className="btn-action" key={location}
          disabled={busy || !current || matched} onClick={() => update('save',{location,expected:current},
          'Save ' + current + ' for ' + location + '? This replaces its previous address of the same type.')}>Save {location}</button>)}
      </div>
      {Object.entries(saved).filter(([,value]) => value).map(([field,value]) =>
        <div key={field} className="wifi-actions">
          <span>{field.slice(0,-1)} · {value}</span>
          <button className="btn-action" disabled={busy} onClick={() => update('remove',{field},'Remove ' + value + '?')}>Remove</button>
        </div>)}
      <button className="btn-primary" disabled={busy || (!enabled && !Object.values(saved).some(Boolean))}
        onClick={() => update(enabled ? 'disable' : 'enable',{},enabled
          ? 'Allow guest access from any network again?' : 'Restrict guests to the saved networks now? Other guests must request access.')}>
        {enabled ? 'Disable restrictions' : 'Enable restrictions'}
      </button>
    </>}
  </section>;
}
