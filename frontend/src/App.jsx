import { NetworkGate } from './components/Networks';
import React, { useState, useEffect } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import SpaControls from './components/SpaControls';
import Login from './components/Login';
import AdminPanel from './components/AdminPanel';
import AccessGate from './components/AccessGate';
import {
  getSpaStatus,
  toggleSpaDevice,
  getActiveReservation,
  setHeatingRate,
  getSpaSessionHistory
} from './services/spaAPI';

const getWithinSpaHours = () => {
  const hour = Number(new Intl.DateTimeFormat('en-US', {
    hour: '2-digit', hourCycle: 'h23', timeZone: 'America/Los_Angeles'
  }).format(new Date()));
  return hour >= 5 && hour < 22; // 5am - 10pm (lockout 10p-5a)
};

function App() {
  const location = useLocation();
  const isAdminRoute = location.pathname.startsWith('/admin');
  const [authenticated, setAuthenticated] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const urlKey = params.get('key');
    const storedKey = localStorage.getItem('accessKey');

    if (urlKey) {
      localStorage.setItem('accessKey', urlKey);
      return true;
    }

    return !!storedKey;
  });
  const [isAdmin, setIsAdmin] = useState(null);
  const [wifiError, setWifiError] = useState('');
  useEffect(() => {
    const blocked = event => setWifiError(event.detail);
    window.addEventListener('wifi-blocked', blocked);
    return () => window.removeEventListener('wifi-blocked', blocked);
  }, []);
  const [night, setNight] = useState(null);
  const [guestStatus, setGuestStatus] = useState(null);
  const [monthlyStats, setMonthlyStats] = useState(null);
  const [sessionHistory, setSessionHistory] = useState([]);

  const [withinSpaHours, setWithinSpaHours] = useState(getWithinSpaHours());
  const [spaData, setSpaData] = useState({
    spaMode: false,
    spaHeater: false,
    jetPump: false,
    filterPump: false,
    connected: true,
    airTemp: null,
    spaTemp: null,
    poolTemp: null,
    spaSetPoint: null,
    lastUpdate: null,
    session: null
  });
  const [lastKnownRate, setLastKnownRate] = useState(null);
  const [heatingHistory, setHeatingHistory] = useState(() => {
    try {
      const saved = localStorage.getItem('spaHeatingHistory');
      if (saved) {
        const parsed = JSON.parse(saved);
        // Clean out stale data immediately on load to prevent weird ETA jumps
        return parsed.filter(h => Date.now() - h.time < 30 * 60 * 1000);
      }
    } catch (e) {}
    return [];
  });

  useEffect(() => {
    localStorage.setItem('spaHeatingHistory', JSON.stringify(heatingHistory));

    // Sync newly calculated rates to the backend
    if (heatingHistory.length >= 2) {
      const first = heatingHistory[0];
      const last = heatingHistory[heatingHistory.length - 1];
      const timeDiffMin = (last.time - first.time) / 60000;
      
      if (timeDiffMin >= 3) { // Require 3 mins of data for a "real" rate sync
        const ratePerMin = (last.temp - first.temp) / timeDiffMin;
        const ratePerHr = ratePerMin * 60;
        
        // Only sync if the rate is realistic (5 to 60 F/hr)
        if (ratePerHr >= 5 && ratePerHr <= 60) {
          if (!lastKnownRate || Math.abs(ratePerHr - lastKnownRate) > 2) {
            setLastKnownRate(ratePerHr);
            setHeatingRate(ratePerHr).catch(e => console.error('Failed to sync rate', e));
          }
        }
      }
    }
  }, [heatingHistory, lastKnownRate]);

  const [loading, setLoading] = useState(true);
  const [statusFailures, setStatusFailures] = useState(0);
  const [commandState, setCommandState] = useState({
    active: false,
    message: '',
    device: null
  });
  const [sessionRequired, setSessionRequired] = useState(false);
  const resumeGuest = React.useCallback(active => {
    setWithinSpaHours(getWithinSpaHours());
    setSpaData(previous => ({ ...previous, lastUpdate: null, connected: false }));
    setLoading(active);
    setSessionRequired(!active);
    setWifiError('');
  }, []);
  const [sessionMessage, setSessionMessage] = useState('');

  const applyBackendStatus = (status) => {
    setStatusFailures(0);
    const now = status.lastUpdate ? new Date(status.lastUpdate) : new Date();
    const currentTemp = status.spaMode && Number.isFinite(status.spaTemp) ? status.spaTemp : null;

    setSpaData((prev) => ({
      ...prev,
      spaMode: !!status.spaMode,
      spaHeater: !!status.spaHeater,
      jetPump: !!status.jetPump,
      filterPump: !!status.filterPump,
      airTemp: Number.isFinite(status.airTemp) ? status.airTemp : null,
      spaTemp: currentTemp,
      poolTemp: Number.isFinite(status.poolTemp) ? status.poolTemp : null,
      spaSetPoint: Number.isFinite(status.spaSetPoint) ? status.spaSetPoint : null,
      connected: status.connected !== undefined ? !!status.connected : true,
      lastUpdate: now,
      session: status.session || null
    }));

    if (status.lastHeatingRate && status.lastHeatingRate !== lastKnownRate) {
      setLastKnownRate(status.lastHeatingRate);
    }

    // Circulation alone does not establish a heating trend.
    if (status.connected && status.spaHeater && status.spaMode && currentTemp !== null) {
      setHeatingHistory(prev => {
        const newEntry = { temp: currentTemp, time: now.getTime() };
        // Keep last 30 minutes of history
        const filtered = prev.filter(h => now.getTime() - h.time < 30 * 60 * 1000);
        // Only add if temp changed or it's been a while (1 min)
        const last = filtered[filtered.length - 1];
        if (!last || last.temp !== currentTemp || now.getTime() - last.time >= 60000) {
          return [...filtered, newEntry];
        }
        return filtered;
      });
    } else {
      setHeatingHistory([]); // Reset when both are off
    }
  };


  const checkAdmin = async () => {
    try {
      const res = await getActiveReservation();
      // If we got here, we are an admin (no 403 error)
      setGuestStatus(res.guestStatus);
      setNight(res.night);
      setMonthlyStats(res.monthlyStats);
      setIsAdmin(true);

      // Fetch session history
      try {
        const history = await getSpaSessionHistory();
        setSessionHistory(history);
      } catch (historyErr) {
        console.error('Failed to fetch session history:', historyErr);
      }

      return true;
    } catch (err) {
      console.log('Not an admin, redirecting...');
      setIsAdmin(false);
      return false;
    }
  };

  const handleLogin = (key) => {
    localStorage.setItem('accessKey', key);
    setWifiError('');
    setAuthenticated(true);
    // Explicitly re-check admin status after a manual login
    checkAdmin();
  };

  const calculateHeatEstimate = () => {
    if (!spaData.connected || !spaData.spaHeater || !spaData.spaMode || !spaData.spaTemp) return null;
    const target = spaData.spaSetPoint || 101;
    if (spaData.spaTemp >= target) return { eta: 'Ready! 🎉', ratePerHr: null, hasRealData: true };

    const diff = target - spaData.spaTemp;

    if (heatingHistory.length >= 2) {
      const first = heatingHistory[0];
      const last = heatingHistory[heatingHistory.length - 1];
      const tempDiff = last.temp - first.temp;
      const timeDiffMin = (last.time - first.time) / (1000 * 60);

      if (timeDiffMin >= 3) { // Require at least 3 minutes to trust the "live" trend
        let ratePerHr;
        let hasRealData = false;

        if (tempDiff > 0) {
          const ratePerMin = tempDiff / timeDiffMin;
          ratePerHr = ratePerMin * 60;
          hasRealData = true;
        } else {
          // Temp is flat or decreasing (cycling) - fall back to 30F/hr floor as requested
          ratePerHr = Math.max(lastKnownRate || 30, 30);
          hasRealData = false;
        }

        // Final safety check: if rate is absurdly low, use 30F/hr fallback
        if (ratePerHr < 5) ratePerHr = 30;

        let minsRemaining = Math.ceil(diff / (ratePerHr / 60));
        
        // Cap the estimate at 8 hours (480 mins) to prevent UI breakage from crazy numbers
        if (minsRemaining > 480) minsRemaining = 480;

        const readyTime = new Date(Date.now() + minsRemaining * 60 * 1000);
        const timeStr = readyTime.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
        
        return {
          eta: minsRemaining >= 480 ? `~8+ hours  ·  ready later` : `~${minsRemaining} min  ·  ready by ${timeStr}`,
          ratePerHr: hasRealData ? ratePerHr.toFixed(1) : `${ratePerHr.toFixed(1)} (est)`,
          hasRealData
        };
      }
    }

    // Not enough time elapsed yet (less than 3 mins) - Use 30F/hr or stored rate
    const fallbackRate = Math.max(lastKnownRate || 30, 30);
    let minsRemaining = Math.ceil(diff / (fallbackRate / 60));
    if (minsRemaining > 480) minsRemaining = 480;

    const readyTime = new Date(Date.now() + minsRemaining * 60 * 1000);
    const timeStr = readyTime.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    
    return { 
      eta: minsRemaining >= 480 ? `~8+ hours  ·  ready later` : `~${minsRemaining} min  ·  ready by ${timeStr}`, 
      ratePerHr: `${fallbackRate.toFixed(1)} (est)`, 
      hasRealData: false 
    };
  };

  const fetchSpaStatus = async () => {
    if (!authenticated) return;
    try {
      const status = await getSpaStatus();
      applyBackendStatus(status);
      setSessionRequired(false);
    } catch (err) {
      console.error('Failed to fetch spa status:', err);
      if (err.response?.status === 401) {
        // The stored key is no longer valid, clear it and reload to get the default guest key
        localStorage.removeItem('accessKey');
        window.location.href = '/';
        return;
      }
      if (err.response?.status === 402) {
        setSessionRequired(true);
        setSessionMessage(err.response.data.message);
        // Clear spa data so we don't show stale info behind the gate
        setSpaData(prev => ({ ...prev, lastUpdate: null }));
        return;
      }
      setStatusFailures((prev) => {
        const next = prev + 1;
        if (next >= 5) {
          setSpaData((prevData) => ({ ...prevData, connected: false }));
        }
        return next;
      });
    } finally {
      setLoading(false);
    }
  };

  const handleToggle = async (device) => {
    if (!authenticated) return;
    if (commandState.active && commandState.device === device) {
      setCommandState((prev) => ({
        ...prev,
        message: 'Working on your previous request...'
      }));
      return;
    }

    const setCommandMessage = (message) =>
      setCommandState({ active: true, message, device });

    const ensureSpaStarts = async (retries = 3) => {
      let latestStatus = await getSpaStatus();
      
      // If spa is already fully on, return immediately
      if (latestStatus?.spaMode && latestStatus?.spaHeater) {
        return latestStatus;
      }

      for (let attempt = 0; attempt < retries; attempt++) {
        const attemptLabel = attempt === 0
          ? 'Starting spa...'
          : `Retrying to start spa (attempt ${attempt + 1}/${retries})...`;
        setCommandMessage(attemptLabel);

        // Only toggle if the current state doesn't match the target state (ON)
        if (!latestStatus?.spaMode) {
          await toggleSpaDevice('spa-mode');
        }
        if (!latestStatus?.spaHeater) {
          await toggleSpaDevice('spa-heater');
        }

        // Wait for system to receive and update state
        await new Promise((resolve) => setTimeout(resolve, 2000));
        latestStatus = await getSpaStatus();

        if (latestStatus?.spaMode && latestStatus?.spaHeater) {
          break;
        }
      }

      return latestStatus;
    };

    const ensureDeviceState = async (targetState, statusKey, retries = 3) => {
      let latestStatus = await getSpaStatus();
      const friendlyName =
        statusKey === 'jetPump' ? 'jet pump' : 'filter pump';

      // If the device is already in the target state, return immediately
      if (latestStatus && Boolean(latestStatus[statusKey]) === targetState) {
        return latestStatus;
      }

      for (let attempt = 0; attempt < retries; attempt++) {
        const attemptLabel = attempt === 0
          ? `Sending ${friendlyName} command...`
          : `Confirming ${friendlyName} change (attempt ${attempt + 1}/${retries})...`;
        setCommandMessage(attemptLabel);

        // Only toggle if the current state doesn't match the target state
        if (latestStatus && Boolean(latestStatus[statusKey]) !== targetState) {
          await toggleSpaDevice(device);
        }

        // Wait for system to receive and update state
        await new Promise((resolve) => setTimeout(resolve, 2000));
        latestStatus = await getSpaStatus();
        
        if (latestStatus && Boolean(latestStatus[statusKey]) === targetState) {
          break;
        }
      }

      return latestStatus;
    };

    try {
      setLoading(true);

      if (device === 'spa') {
        const targetOn = !spaData.spaMode;

        if (targetOn) {
          const status = await ensureSpaStarts();
          if (status) applyBackendStatus(status);
        } else {
          setCommandState({ active: true, message: 'Shutting spa down...' });
          
          let currentStatus = await getSpaStatus();
          if (currentStatus) {
            // Only toggle off if currently on to prevent accidental activation
            if (currentStatus.spaMode) {
              await toggleSpaDevice('spa-mode');
            }
            if (currentStatus.spaHeater) {
              await toggleSpaDevice('spa-heater');
            }
            if (currentStatus.filterPump) {
              await toggleSpaDevice('filter-pump');
            }
          } else {
            // Fallback to local react state if status fetch fails
            if (spaData.spaMode) await toggleSpaDevice('spa-mode');
            if (spaData.spaHeater) await toggleSpaDevice('spa-heater');
            if (spaData.filterPump) await toggleSpaDevice('filter-pump');
          }

          // Wait and get updated status
          await new Promise((resolve) => setTimeout(resolve, 2000));
          const status = await getSpaStatus();
          if (status) applyBackendStatus(status);
        }
      } else {
        const targetOn = device === 'jet-pump' ? !spaData.jetPump : !spaData.filterPump;
        const statusKey = device === 'jet-pump' ? 'jetPump' : 'filterPump';
        const status = await ensureDeviceState(targetOn, statusKey);

        if (status) {
          applyBackendStatus(status);
        } else {
          setCommandMessage('Waiting for backend reading...');
        }
      }

      // Refresh status shortly after sending commands
      setTimeout(fetchSpaStatus, 2000);
    } catch (err) {
      console.error(`Failed to toggle ${device}:`, err);
    } finally {
      setLoading(false);
      setCommandState({ active: false, message: '', device: null });
    }
  };

  useEffect(() => {
    if (!authenticated) return;
    checkAdmin();
  }, [authenticated]);

  useEffect(() => {
    const interval = setInterval(() => {
      setWithinSpaHours(getWithinSpaHours());
    }, 60000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const key = localStorage.getItem('accessKey');
    if (!authenticated || !isAdminRoute || !key) return;
    checkAdmin();
  }, [authenticated, isAdminRoute, localStorage.getItem('accessKey')]);

  useEffect(() => {
    if (!authenticated || isAdminRoute || sessionRequired || wifiError) return;
    fetchSpaStatus();
    const interval = setInterval(fetchSpaStatus, 5000);
    return () => clearInterval(interval);
  }, [authenticated, isAdminRoute, sessionRequired, wifiError]);

  // Priority: Handle new keys in the URL even if already authenticated
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlKey = params.get('key');
    const currentKey = localStorage.getItem('accessKey');

    if (urlKey && urlKey !== currentKey) {
      console.log('New key detected in URL, updating session...');
      handleLogin(urlKey);
      // Reset critical states for the new identity
      setSessionRequired(false);
      setLoading(true);
      setIsAdmin(null);
      fetchSpaStatus();
    }
  }, [location.search]);

  if (!isAdminRoute && authenticated && wifiError) {
    return <NetworkGate onAllowed={resumeGuest} unavailable={wifiError === 'wifi_unavailable'} />;
  }
  if (!authenticated) {
    return <Login onLogin={handleLogin} />;
  }
  const lastUpdatedLabel = spaData.lastUpdate
    ? new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit'
    }).format(spaData.lastUpdate)
    : 'pending';



  const guestPage = (
    <div className="app-shell">
      <div className="gradient" aria-hidden></div>
      <div className="app compact">
        <header className="compact-hero card">
          <div>
            <p className="eyebrow">Spa Control</p>
            <h1 style={{ marginBottom: '1rem' }}>Quick access</h1>

            {spaData.connected && spaData.spaHeater && spaData.spaMode && spaData.spaTemp && spaData.spaTemp < (spaData.spaSetPoint || 101) && (() => {
              const estimate = calculateHeatEstimate();
              if (!estimate) return null;
              const progressPct = Math.min(100, Math.max(0, ((spaData.spaTemp - 60) / ((spaData.spaSetPoint || 101) - 60)) * 100));
              return (
                <div className="card" style={{
                  background: 'rgba(255,165,0,0.08)',
                  border: '1px solid rgba(255,165,0,0.25)',
                  padding: '0.9rem 1rem',
                  marginBottom: '1.2rem',
                  borderRadius: '12px'
                }}>
                  {/* ETA row */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '0.55rem' }}>
                    <p style={{ color: 'var(--accent)', fontSize: '0.95rem', fontWeight: 700, margin: 0 }}>
                      🔥 {estimate.eta}
                    </p>
                    {estimate.ratePerHr && (
                      <span style={{ fontSize: '0.75rem', color: 'rgba(255,165,0,0.8)', fontWeight: 500 }}>
                        {estimate.ratePerHr}°F/hr
                      </span>
                    )}
                  </div>

                  {/* Progress bar */}
                  <div style={{ position: 'relative', height: '6px', background: 'rgba(255,255,255,0.08)', borderRadius: '99px', overflow: 'hidden' }}>
                    <div style={{
                      position: 'absolute', left: 0, top: 0, height: '100%',
                      width: `${progressPct}%`,
                      background: 'linear-gradient(90deg, rgba(255,140,0,0.6), rgba(255,200,0,0.9))',
                      borderRadius: '99px',
                      transition: 'width 1s ease'
                    }} />
                  </div>

                  {/* Labels under bar */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '0.3rem' }}>
                    <span className="muted" style={{ fontSize: '0.7rem' }}>{spaData.spaTemp}°F now</span>
                    <span className="muted" style={{ fontSize: '0.7rem' }}>Target: {spaData.spaSetPoint || 101}°F</span>
                  </div>
                </div>
              );
            })()}
          </div>
          <div className="badge-row tight">
            <span className={`pill ${spaData.connected ? 'pill-success' : 'pill-danger'}`}>
              {spaData.connected ? '🟢 Online' : '🔴 Offline'}
            </span>
            <span className={`pill ${withinSpaHours ? 'pill-info' : 'pill-warning'}`}>
              {withinSpaHours ? '5a–10p PT Access' : 'Outside hours (10p–5a PT)'}
            </span>
            {spaData.session?.active && (
              <span className="pill pill-ghost" style={{ border: '1px solid rgba(255,255,255,0.2)', color: 'var(--brand)' }}>
                ⏳ {Math.ceil(spaData.session.timeRemainingMs / 60000)}m remaining
              </span>
            )}
            <span className="pill pill-ghost">Updated {lastUpdatedLabel}</span>
          </div>
        </header>

        <main className="app-main compact-main">
          <SpaControls
            spaMode={spaData.spaMode}
            spaTemp={spaData.spaTemp}
            spaHeater={spaData.spaHeater}
            jetPump={spaData.jetPump}
            filterPump={spaData.filterPump}
            connected={spaData.connected}
            commandMessage={commandState.message}
            commandActive={commandState.active}
            onToggle={handleToggle}
            disabled={loading || !withinSpaHours || commandState.active}
          />
        </main>
      </div>
    </div>
  );

  const loadingScreen = (
    <div className="app">
      <div className="loading">
        <div className="spinner"></div>
        <p>Connecting to spa system...</p>
      </div>
    </div>
  );

  return (
    <Routes>
      <Route
        path="/admin"
        element={
          isAdmin === null ? (
            loadingScreen
          ) : isAdmin ? (
            <AdminPanel night={night} guestStatus={guestStatus} monthlyStats={monthlyStats} sessionHistory={sessionHistory} onRefresh={checkAdmin} />
          ) : (
            <Login onLogin={handleLogin} />
          )
        }
      />
      <Route
        path="/"
        element={
          loading && !spaData.lastUpdate ? (
            loadingScreen
          ) : sessionRequired ? (
            <AccessGate withinSpaHours={withinSpaHours} onUnlocked={fetchSpaStatus} />
          ) : (
            guestPage
          )
        }
      />
      <Route path="*" element={<Navigate to="/" />} />
    </Routes>
  );
}

export default App;
