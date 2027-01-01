import Networks from './Networks';
import React, { useState } from 'react';
import api, { clearSpaSession } from '../services/spaAPI';

function formatDate(dateStr) {
  const date = new Date(dateStr);
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
}

const AdminPanel = ({ night, guestStatus, monthlyStats, sessionHistory = [], onRefresh }) => {
  const [clearing, setClearing] = useState(false);

  const handleClearSession = async () => {
    if (!window.confirm("Shut down the equipment and end the guest timer now?")) return;
    setClearing(true);
    try {
      await clearSpaSession();
      alert("Session ended successfully.");
      if (onRefresh) onRefresh();
    } catch (err) {
      console.error("Failed to clear session:", err);
      alert("Failed to end the session.");
    } finally {
      setClearing(false);
    }
  };

  const formatExpiry = (iso) => {
    if (!iso) return 'Not set';
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    }).format(new Date(iso));
  };



  const handleLogout = () => {
    localStorage.removeItem('accessKey');
    window.location.href = '/';
  };

  return (
    <div className="app-shell">
      <div className="gradient" aria-hidden></div>
      <div className="app">
        <header className="compact-hero card" style={{ position: 'relative' }}>
          <button 
            className="btn-action" 
            onClick={handleLogout}
            style={{ position: 'absolute', top: '1rem', right: '1rem', padding: '0.4rem 0.8rem', fontSize: '0.8rem', background: 'rgba(255,255,255,0.1)' }}
          >
            Logout
          </button>
          <div>
            <p className="eyebrow">Admin Dashboard</p>
            <h1>Guest Access Status</h1>
          </div>
        </header>

        <main className="app-main">
          <Networks />
          {night && <NightChecks report={night} onRefresh={onRefresh} />}
          <div className="card glass-card" style={{ padding: '2rem' }}>
            <div className="status-chips">
              <span className={`pill pill-success`}>
                Admin Mode Active
              </span>
            </div>

            <div style={{ marginTop: '1.5rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '2rem' }}>
              <div className="stat-block">
                <p className="small-label">
                  Guest shutoff timer
                </p>
                <h2 style={{ fontSize: '1.6rem', margin: '0.5rem 0' }}>
                  {guestStatus?.active ? 'Active' : 'Idle'}
                </h2>
                {guestStatus?.active && guestStatus.endTime ? (
                  <p className="muted" style={{ fontSize: '0.9rem' }}>
                    Expires: {formatExpiry(guestStatus.endTime)}
                  </p>
                ) : (
                  <p className="muted" style={{ fontSize: '0.9rem' }}>
                    No active timer
                  </p>
                )}
              </div>

              {monthlyStats && (
                <div className="stat-block">
                  <p className="small-label">
                    Usage this Month ({monthlyStats.monthName})
                  </p>
                  <h2 style={{ fontSize: '1.6rem', margin: '0.5rem 0' }}>
                    {monthlyStats.totalHours} <span style={{ fontSize: '1rem', opacity: 0.7 }}>Hours</span>
                  </h2>
                  <p className="muted" style={{ fontSize: '0.9rem' }}>
                    {monthlyStats.sessionCount} total sessions
                  </p>
                </div>
              )}
            </div>

              <div style={{ marginTop: '2.5rem', borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '1.5rem' }}>
                <p className="muted" style={{ fontSize: '0.9rem', marginBottom: '1rem' }}>
                  Approved guests go straight to the controls. The first equipment command starts a three-hour shutoff timer. Guest controls close at 10 PM Pacific.
                </p>
              <div style={{ display: 'flex', gap: '1rem', flexDirection: window.innerWidth < 600 ? 'column' : 'row' }}>
                <button
                    className="btn-action"
                    onClick={() => { if (onRefresh) onRefresh() }}
                    style={{ flex: 1, justifyContent: 'center', background: 'rgba(255, 255, 255, 0.1)', color: '#fff' }}
                  >
                    Refresh Dashboard
                </button>
                {guestStatus?.active && (
                  <button
                      className="btn-action"
                      onClick={handleClearSession}
                      disabled={clearing}
                      style={{ flex: 1, justifyContent: 'center', background: 'rgba(255, 77, 77, 0.1)', color: '#ff4d4d' }}
                    >
                      {clearing ? 'Ending Session...' : 'Shut down equipment'}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Audit Log Card */}
          <div className="card glass-card" style={{ padding: '2rem', marginTop: '2rem' }}>
            <h2 style={{ fontSize: '1.4rem', marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span>📋</span> Recent Session History (60 Days)
            </h2>
            
            {!sessionHistory || sessionHistory.length === 0 ? (
              <p className="muted" style={{ fontSize: '1rem', padding: '1rem 0' }}>No recent usage history recorded.</p>
            ) : (
              <div style={{ maxHeight: '350px', overflowY: 'auto', paddingRight: '0.5rem' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.95rem' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.08)', color: 'var(--muted)' }}>
                      <th style={{ padding: '0.75rem 0.5rem', fontWeight: '600' }}>Date</th>
                      <th style={{ padding: '0.75rem 0.5rem', fontWeight: '600' }}>Time Range</th>
                      <th style={{ padding: '0.75rem 0.5rem', fontWeight: '600', textAlign: 'right' }}>Duration</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sessionHistory.map((session, idx) => {
                      const startDate = new Date(session.start);
                      const endDate = session.end ? new Date(session.end) : null;
                      
                      const dateStr = startDate.toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric'
                      });
                      
                      const startTimeStr = startDate.toLocaleTimeString('en-US', {
                        hour: 'numeric',
                        minute: '2-digit',
                        hour12: true
                      });
                      
                      const endTimeStr = endDate ? endDate.toLocaleTimeString('en-US', {
                        hour: 'numeric',
                        minute: '2-digit',
                        hour12: true
                      }) : 'Running';
                      
                      const isCapped = session.durationMinutes >= 240;
                      const durationStr = session.durationMinutes >= 60 
                        ? `${(session.durationMinutes / 60).toFixed(1)} hrs`
                        : `${session.durationMinutes} mins`;

                      return (
                        <tr 
                          key={idx} 
                          style={{ 
                            borderBottom: '1px solid rgba(255,255,255,0.04)',
                            background: idx % 2 === 0 ? 'rgba(255,255,255,0.01)' : 'transparent'
                          }}
                        >
                          <td style={{ padding: '0.75rem 0.5rem', fontWeight: '500' }}>{dateStr}</td>
                          <td style={{ padding: '0.75rem 0.5rem', color: 'rgba(255,255,255,0.8)' }}>
                            {startTimeStr} – {endTimeStr}
                          </td>
                          <td style={{ padding: '0.75rem 0.5rem', textAlign: 'right', fontWeight: '600' }}>
                            <span 
                              style={{ 
                                color: isCapped ? 'var(--warning)' : 'var(--text)',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.3rem'
                              }}
                              title={isCapped ? "Capped at 4-hour max safety limit" : ""}
                            >
                              {durationStr}
                              {isCapped && <span style={{ fontSize: '0.8rem' }}>⚠️</span>}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};

export default AdminPanel;

function NightChecks({ report, onRefresh }) {
  const { channels, history } = report;
  const [test, setTest] = useState('');
  const sendTest = async () => {
    setTest('Sending…');
    try {
      await api.post('/api/keys/test-email');
      setTest('Accepted by the email provider. Check your inbox and spam folder.');
    } catch (error) {
      setTest(error.response?.status === 429 ? 'Please wait one minute before retrying.'
        : 'Email failed. Check the recipient and email settings in Render.');
    }
  };
  const clock = new Intl.DateTimeFormat('en-US', {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
    timeZone: 'America/Los_Angeles'
  });
  const latest = history[0];
  return (
    <section className="card glass-card" style={{ padding: '1.5rem' }}>
      <div className="control-header">
        <h2>Overnight checks</h2>
        <button className="btn-action" onClick={onRefresh}>Refresh</button>
      </div>
      {latest ? (
        <div role={latest.ok ? 'status' : 'alert'}>
          <p className="small-label">{latest.label} · {clock.format(new Date(latest.time))} PT</p>
          <p style={{ color: latest.ok ? '#60e4c1' : '#ffbf69' }}>{latest.message} {latest.email}</p>
          {!latest.ok && <p>Check the equipment in iAquaLink.</p>}
        </div>
      ) : <p>No checks recorded yet.</p>}
      <p className="muted">{channels.length
        ? 'Alert settings detected for ' + channels.join(' and ')
        : 'Dashboard only. Email and SMS alerts are not configured.'}</p>
      {channels.includes('Email') && <div style={{ marginTop: '1rem' }}>
        <button className="btn-action" disabled={test === 'Sending…'} onClick={sendTest}>Send test email</button>
        <p role="status">{test}</p>
      </div>}
      {history.length > 1 && <details style={{ marginTop: '1rem' }}>
        <summary>Earlier checks ({history.slice(1).filter(item => !item.ok).length} warnings)</summary>
        {history.slice(1).map(item => (
          <p key={item.time}>{clock.format(new Date(item.time))} PT · {item.message} {item.email}</p>
        ))}
      </details>}
    </section>
  );
}
