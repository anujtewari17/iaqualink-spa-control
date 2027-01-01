import { canForecast, measuredRate, heatForecast } from './services/heatForecast';
import { NetworkGate } from './components/Networks';
import React, { useState, useEffect } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import SpaControls from './components/SpaControls';
import Login from './components/Login';
import AdminPanel from './components/AdminPanel';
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

    if (!canForecast(spaData, withinSpaHours)) return;
    const rate = measuredRate(heatingHistory);
    if (rate && (!lastKnownRate || Math.abs(rate - lastKnownRate) > 2)) {
      setLastKnownRate(rate);
      setHeatingRate(rate).catch(e => console.error('Failed to sync rate', e));
    }
  }, [heatingHistory, lastKnownRate]);

  const [loading, setLoading] = useState(true);
  const [statusFailures, setStatusFailures] = useState(0);
  const [commandState, setCommandState] = useState({
    active: false,
    message: '',
    device: null
  });
  const resumeGuest = React.useCallback(() => {
    setWithinSpaHours(getWithinSpaHours());
    setSpaData(previous => ({ ...previous, lastUpdate: null, connected: false }));
    setLoading(true);
    setWifiError('');
  }, []);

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

    if (canForecast(status, getWithinSpaHours())) {
      setHeatingHistory(prev => {
        const newEntry = { temp: currentTemp, time: now.getTime() };
        // Keep last 30 minutes of history
        const timer = status.session?.endTime || null;
        newEntry.timer = timer;
        const filtered = prev.filter(h => h.timer === timer && h.time <= now.getTime()
          && now.getTime() - h.time < 30 * 60 * 1000);
        // Only add if temp changed or it's been a while (1 min)
        const last = filtered[filtered.length - 1];
        if (!last || last.temp !== currentTemp || now.getTime() - last.time >= 60000) {
          return [...filtered, newEntry];
        }
        return filtered;
      });
    } else {
      setHeatingHistory([]);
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

  const fetchSpaStatus = async () => {
    if (!authenticated) return;
    try {
      const status = await getSpaStatus();
      applyBackendStatus(status);
    } catch (err) {
      console.error('Failed to fetch spa status:', err);
      if (err.response?.status === 401) {
        // The stored key is no longer valid, clear it and reload to get the default guest key
        localStorage.removeItem('accessKey');
        window.location.href = '/';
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
    if (!authenticated || isAdminRoute || wifiError) return;
    fetchSpaStatus();
    const interval = setInterval(fetchSpaStatus, 5000);
    return () => clearInterval(interval);
  }, [authenticated, isAdminRoute, wifiError]);

  // Priority: Handle new keys in the URL even if already authenticated
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlKey = params.get('key');
    const currentKey = localStorage.getItem('accessKey');

    if (urlKey && urlKey !== currentKey) {
      console.log('New key detected in URL, updating session...');
      handleLogin(urlKey);
      // Reset critical states for the new identity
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



  const estimate = heatForecast(spaData, withinSpaHours, heatingHistory, lastKnownRate);
  const guestPage = (
    <div className="app-shell">
      <div className="gradient" aria-hidden></div>
      <div className="app compact">
        <header className="compact-hero card">
          <div>
            <p className="eyebrow">Spa Control</p>
            <h1 style={{ marginBottom: '1rem' }}>Quick access</h1>

            {estimate && (
              <section className="heat-forecast" aria-label="Water temperature forecast">
                <strong>
                  {estimate.ready ? 'Target temperature reached' :
                    estimate.minutes >= 480 ? 'Estimated time to target: 8+ hours' :
                      `~${estimate.minutes} min · ready by ${estimate.readyTime} PT`}
                </strong>
                {!estimate.ready && (
                  <small>
                    {estimate.conditional
                      ? `If heating at ${estimate.rate.toFixed(1)}°F/hr (${estimate.source.toLowerCase()})`
                      : `${estimate.source} rate · ${estimate.rate.toFixed(1)}°F/hr`}
                  </small>
                )}
                {estimate.pastShutdown && <small>Auto-off is scheduled before this estimate.</small>}
                <div className="heat-track" aria-hidden="true">
                  <div style={{width: `${Math.min(100, 100 * (spaData.spaTemp - estimate.start) / (estimate.target - estimate.start))}%`}} />
                </div>
                <div className="heat-labels">
                  <span>{spaData.spaTemp}°F now</span>
                  <span>{spaData.spaSetPoint ? 'Target' : 'Assumed target'}: {estimate.target}°F</span>
                </div>
              </section>
            )}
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
                ⏳ {Math.ceil(spaData.session.timeRemainingMs / 60000)}m until auto-off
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
            disabled={loading || !spaData.connected || !spaData.lastUpdate || !withinSpaHours || commandState.active}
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
