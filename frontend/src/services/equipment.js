// iAquaLink exposes toggles, so retry only reads. Each action starts with
// a fresh snapshot and checks the result before touching another circuit.
export async function changeEquipment(device, displayed, { read, toggle, wait }) {
  const circuits = {
    'spa-mode': 'spaMode', 'spa-heater': 'spaHeater',
    'jet-pump': 'jetPump', 'filter-pump': 'filterPump'
  };
  const spa = device === 'spa';
  const target = !displayed[spa ? 'spaMode' : circuits[device]];
  const commands = spa
    ? (target ? ['spa-mode', 'spa-heater'] : ['spa-mode', 'spa-heater', 'filter-pump'])
    : [device];

  let status = await read();
  for (const command of commands) {
    const field = circuits[command];
    if (!status?.connected || typeof status[field] !== 'boolean') {
      throw new Error('Equipment state unavailable');
    }
    if (status[field] === target) continue;
    if (command === 'spa-heater' && target && !status.spaMode) break;
    await toggle(command);
    for (let attempt = 0; attempt < 3; attempt++) {
      await wait();
      status = await read();
      if (!status?.connected || status[field] === target) break;
    }
    if (!status?.connected || status[field] !== target) return {status, confirmed:false};
  }
  return {status, confirmed:commands.every(command => status[circuits[command]] === target)};
}
