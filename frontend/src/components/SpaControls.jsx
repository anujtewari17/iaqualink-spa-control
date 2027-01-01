import React from 'react';

const circuits = [
  ['spa', 'Spa', 'M12 2v10 M6 5a9 9 0 1 0 12 0'],
  ['jet-pump', 'Jets', 'M2 8h11a3 3 0 1 0-3-3 M2 12h17a3 3 0 1 0-3 3 M4 16h6a3 3 0 1 1-3 3'],
  ['filter-pump', 'Filter', 'M2 6q2.5-3 5 0t5 0t5 0t5 0 M2 12q2.5-3 5 0t5 0t5 0t5 0 M2 18q2.5-3 5 0t5 0t5 0t5 0']
];

export default function SpaControls({spaMode, jetPump, filterPump, connected,
  commandMessage, commandActive, onToggle, disabled}) {
  const states = [spaMode, jetPump, filterPump];
  return <section className="equipment">
    <h2>Spa & Jets</h2>
    {commandMessage && <p role="status">{commandMessage}</p>}
    <div className="switches">
      {circuits.map(([device, label, path], i) => {
        const on = connected && states[i];
        return <button key={device} aria-pressed={connected ? on : undefined}
          className={`ctrl-btn ${i === 0 ? 'spa-btn' : ''}`}
          onClick={() => onToggle(device)} disabled={disabled || commandActive}>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <path d={path}/>
          </svg>
          {label}
          <span>{connected ? (on ? 'On' : 'Off') : 'Offline'}</span>
          <i aria-hidden="true"/>
        </button>;
      })}
    </div>
  </section>;
}
