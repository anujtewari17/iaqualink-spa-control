import React, { useEffect, useState } from 'react';
import api from '../services/spaAPI';

const endpoint = '/api/networks';

export function NetworkGate({ unavailable }) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  async function request() {
    setBusy(true);
    try {
      await api.post(endpoint + '/request');
      setSent(true);
      setMessage('Request sent. Once your host approves, tap Check access.');
    } catch (error) {
      setMessage(error.response?.status === 409 ? 'Your connection changed. Tap Check access.'
        : 'Please wait a few minutes and try again, or contact your host.');
    } finally { setBusy(false); }
  }
  return <main className="app"><section className="card wifi-card">
    <p className="eyebrow">Spa control</p>
    <h1>{unavailable ? 'Unable to check access' : 'Connect to the property Wi-Fi'}</h1>
    {!unavailable && <>
      <p>Turn off cellular data, VPN or Private Relay and tap Check access. Already on the property Wi-Fi? Send your network address to your host for approval.</p>
      <button className="btn-primary" disabled={sent || busy} onClick={request}>
        {sent ? 'Request sent' : busy ? 'Sending…' : 'Request access'}
      </button>
    </>}
    {message && <p role="status">{message}</p>}
    <button className="btn-action" onClick={() => window.location.reload()}>Check access</button>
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
