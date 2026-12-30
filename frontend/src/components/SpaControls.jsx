import React from 'react';

function SpaControls({
  spaMode,
  spaHeater,
  spaTemp,
  jetPump,
  filterPump,
  connected,
  commandMessage,
  commandActive,
  onToggle,
  disabled
}) {
  const spaButtonClasses = ['ctrl-btn', 'spa-btn'];
  if (spaMode) {
    spaButtonClasses.push('active');
  }

  const spaLabel = spaMode
    ? typeof spaTemp === 'number'
      ? `${spaTemp}°`
      : '...'
    : 'Off';

  return (
    <div className="card control-card compact-card">
      <div className="control-header">
        <div>
          <p className="eyebrow">Main controls</p>
          <h2>Spa & Jets</h2>
        </div>
        <div className="status-chips">
          <span className={`pill ${connected ? 'pill-success' : 'pill-danger'}`}>
            {connected ? 'Connected' : 'Offline'}
          </span>
        </div>
      </div>
      
      <p role="status" style={{ marginBottom: '1rem' }}>
        {connected
          ? `Spa mode ${spaMode ? 'on' : 'off'} · ${spaHeater ? 'Heater reported on' : 'Heating unconfirmed'}`
          : 'Equipment status unavailable'}
      </p>

      {commandMessage && (
        <div className="muted" role="status" style={{ marginBottom: '1rem', textAlign: 'center', fontStyle: 'italic' }}>
          {commandMessage}
        </div>
      )}

      <div className="ctrl-grid">
        <button
          className={spaButtonClasses.join(' ')}
          onClick={() => onToggle('spa')}
          disabled={disabled}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
            <span style={{ fontSize: '2.2rem' }}>🛁</span>
            <span className="spa-label">Spa</span>
          </div>
          <span className="spa-temp">{spaLabel}</span>
        </button>

        <button
          className={`ctrl-btn ${jetPump ? 'active' : ''}`}
          onClick={() => onToggle('jet-pump')}
          disabled={disabled || commandActive}
        >
          <span style={{ fontSize: '1.8rem' }}>💨</span>
          <span className="label">Jets</span>
        </button>

        <button
          className={`ctrl-btn ${filterPump ? 'active' : ''}`}
          onClick={() => onToggle('filter-pump')}
          disabled={disabled || commandActive}
        >
          <span style={{ fontSize: '1.8rem' }}>🌊</span>
          <span className="label">Filter</span>
        </button>
      </div>
    </div>
  );
}

export default SpaControls;
