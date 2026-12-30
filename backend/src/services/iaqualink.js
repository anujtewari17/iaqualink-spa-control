import { equipmentState } from './nightCheck.js';
import axios from 'axios';
import dotenv from 'dotenv';
import usageLogger from './usageLogger.js';

const http = axios.create({ timeout: 10000 });

dotenv.config();

class IaqualinkService {
  constructor() {
    this.apiBase = process.env.IAQUALINK_API_BASE || 'https://prod.zodiac-io.com';
    this.devicesUrl = process.env.IAQUALINK_DEVICES_URL || 'https://r-api.iaqualink.net/devices.json';
    this.sessionUrl = process.env.IAQUALINK_SESSION_URL || 'https://p-api.iaqualink.net/v1/mobile/session.json';

    this.username = process.env.IAQUALINK_USERNAME;
    this.password = process.env.IAQUALINK_PASSWORD;
    this.deviceId = process.env.IAQUALINK_DEVICE_ID;
    this.jetPumpCommand = process.env.JET_PUMP_COMMAND || 'aux_4';

    if (!process.env.JET_PUMP_COMMAND) {
      console.warn(
        'JET_PUMP_COMMAND not set - defaulting jet pump to aux_4. Set JET_PUMP_COMMAND in the .env file if jets use a different circuit.'
      );
    }

    this.sessionId = null;
    this.authToken = null;
    this.userId = null;
    this.devices = [];
    this.currentDevice = null;
    this.lastLogin = null;
    this.sessionTimeout = parseInt(process.env.SESSION_TIMEOUT) || 43200000; // 12 hours

    if (!this.username || !this.password) {
      throw new Error('IAQUALINK_USERNAME and IAQUALINK_PASSWORD must be set in environment variables');
    }
  }

  async login() {
    try {
      const response = await http.post(`${this.apiBase}/users/v1/login`, {
        api_key: 'EOOEMOW4YR6QNB07', // Standard API key for iAqualink
        email: this.username,
        password: this.password
      });

      const data = response.data;
      this.authToken = data.authentication_token;
      this.userId = data.id;
      this.sessionId = data.session_id;
      this.lastLogin = Date.now();
      console.log('\u2705 Successfully logged in to iAqualink');

      return true;
    } catch (error) {
      console.error('❌ Login failed:', error.response?.data || error.message);
      throw new Error('Failed to authenticate with iAqualink');
    }
  }

  async getDevices() {
    try {
      const response = await http.get(this.devicesUrl, {
        params: {
          api_key: 'EOOEMOW4YR6QNB07',
          authentication_token: this.authToken,
          user_id: this.userId
        }
      });

      this.devices = response.data || [];

      // Select device - use specified device ID or first available
      if (this.deviceId) {
        this.currentDevice = this.devices.find(device => device.serial_number === this.deviceId);
        if (!this.currentDevice) {
          throw new Error(`Device with serial ${this.deviceId} not found`);
        }
      } else {
        this.currentDevice = this.devices[0];
      }

      if (!this.currentDevice) {
        throw new Error('No devices found in account');
      }
      return this.devices;
    } catch (error) {
      console.error('❌ Failed to get devices:', error.response?.data || error.message);
      throw new Error('Failed to retrieve devices');
    }
  }

  async ensureAuthenticated() {
    const now = Date.now();

    // Check if we need to login or refresh session
    if (!this.authToken || !this.sessionId || 
        (this.lastLogin && (now - this.lastLogin) > this.sessionTimeout)) {
      await this.login();
      await this.getDevices();
    }
  }

  async getDeviceStatus() {
    await this.ensureAuthenticated();
    try {
      const response = await http.get(this.sessionUrl, {
        params: {
          actionID: 'command',
          command: 'get_devices',
          serial: this.currentDevice.serial_number,
          sessionID: this.sessionId
        }
      });

      const data = response.data;
      const screen = data.devices_screen || [];
      const auxStatus = {};
      screen.forEach(item => {
        const key = Object.keys(item)[0];
        if (key && key.toLowerCase().startsWith('aux')) {
          const info = item[key];
          let flattened = {};
          if (Array.isArray(info)) {
            info.forEach(obj => {
              if (obj && typeof obj === 'object') {
                Object.assign(flattened, obj);
              }
            });
          } else if (info && typeof info === 'object') {
            flattened = info;
          }
          auxStatus[key] = flattened;
        }
      });
      this.auxStatus = auxStatus;
      return auxStatus;
    } catch (error) {
      console.error('❌ Failed to get device status:', error.response?.data || error.message);
      throw new Error('Failed to retrieve device status');
    }
  }

  async getSpaStatus({ verify = false } = {}) {
    await this.ensureAuthenticated();

    try {
      const response = await http.get(this.sessionUrl, {
        params: {
          actionID: 'command',
          command: 'get_home',
          serial: this.currentDevice.serial_number,
          sessionID: this.sessionId
        }
      });

      const data = response.data;
      const flatStatus = data.home_screen.reduce((acc, item) => ({ ...acc, ...item }), {});

      const auxKeys = Object.keys(flatStatus).filter(k => k.toLowerCase().startsWith('aux'));
      const auxStates = {};
      auxKeys.forEach(key => {
        auxStates[key] = flatStatus[key];
      });

      const normalize = (str) => str.replace(/[^a-z0-9]/gi, '').toLowerCase();
      const jetKey = auxKeys.find(k => normalize(k) === normalize(this.jetPumpCommand));
      const rawJet = jetKey ? flatStatus[jetKey] : undefined;
      const jetPumpStatus = ['1', 1, 'on', 'ON', true].includes(rawJet);

      let auxDetails = null;
      try {
        auxDetails = await this.getDeviceStatus();
      } catch (auxErr) {
        console.warn('⚠️ AUX status fetch failed (non-fatal):', auxErr.message);
      }

      // Prefer AUX circuit status for jet pump if available
      let jetPumpActual = jetPumpStatus;
      if (auxDetails && auxDetails[this.jetPumpCommand]) {
        const auxState = auxDetails[this.jetPumpCommand].state;
        jetPumpActual = ['1', 1, 'on', 'ON', true].includes(auxState);
      }

      const status = {
        airTemp: parseInt(flatStatus.air_temp, 10) || null,
        spaTemp: (flatStatus.spa_temp && parseInt(flatStatus.spa_temp, 10) > 0) ? parseInt(flatStatus.spa_temp, 10) : null,
        poolTemp: (flatStatus.pool_temp && parseInt(flatStatus.pool_temp, 10) > 0) ? parseInt(flatStatus.pool_temp, 10) : null,
        spaSetPoint: parseInt(flatStatus.spa_set_point, 10) || null,
        spaMode: flatStatus.spa_pump === '1',
        spaHeater: flatStatus.spa_heater === '3',
        jetPump: jetPumpActual,
        filterPump: flatStatus.pool_pump === '1', // Add filter pump status
        connected: flatStatus.status === 'Online',
        lastUpdate: new Date().toISOString(),
        auxCircuits: auxDetails
      };

      if (verify) {
        status.equipment = equipmentState(flatStatus, auxDetails?.[this.jetPumpCommand]?.state ?? rawJet);
      }
      return status;

    } catch (error) {
      console.error('❌ Failed to get spa status:', error.response?.data || error.message);
      throw new Error('Failed to retrieve spa status');
    }
  }

  async toggleDevice(deviceName) {
    await this.ensureAuthenticated();

    const deviceMap = {
      'spa-mode': 'spa_pump',
      'spa-heater': 'spa_heater',
      'jet-pump': this.jetPumpCommand,
      'filter-pump': 'pool_pump' // Add filter pump control
    };

    const command = deviceMap[deviceName];
    if (!command) {
      throw new Error(`Unknown device: ${deviceName}`);
    }

    try {
      const response = await http.get(this.sessionUrl, {
        params: {
          actionID: 'command',
          command: 'set_' + command,
          serial: this.currentDevice.serial_number,
          sessionID: this.sessionId
        }
      });
      return response.data;
    } catch (error) {
      console.error(`❌ Failed to toggle ${deviceName}:`, error.response?.data || error.message);
      throw new Error(`Failed to toggle ${deviceName}`);
    }
  }

  async setSpaTemperature(temperature) {
    await this.ensureAuthenticated();

    try {
      const response = await http.get(this.sessionUrl, {
        params: {
          actionID: 'command',
          command: 'set_spa_set_point',
          serial: this.currentDevice.serial_number,
          sessionID: this.sessionId,
          temp: temperature
        }
      });
      return response.data;
    } catch (error) {
      console.error(`❌ Failed to set spa temperature:`, error.response?.data || error.message);
      throw new Error('Failed to set spa temperature');
    }
  }

  async turnOnSpa() {
    await this.ensureAuthenticated();
    console.log('[Iaqualink] Starting spa system...');
    
    // 1. Turn on Spa Pump (Mode)
    await this.toggleDevice('spa-mode');
    await new Promise(r => setTimeout(r, 1500));
    
    // 2. Turn on Spa Heater
    await this.toggleDevice('spa-heater');
    await new Promise(r => setTimeout(r, 1500));
    
    // 3. Ensure Filter Pump is off (usually required for spa mode)
    const status = await this.getSpaStatus();
    if (status.filterPump) {
      await this.toggleDevice('filter-pump');
    }
    
    console.log('[Iaqualink] Spa system started successfully.');
    usageLogger.startSession();
  }

  async turnOffAllEquipment() {
    // Session expiry and the overnight timer can fire in the same minute.
    if (!this.shutdownPending) {
      this.shutdownPending = this.shutdownOnce().finally(() => { this.shutdownPending = null; });
    }
    return this.shutdownPending;
  }

  async shutdownOnce() {
    await this.ensureAuthenticated();
    const status = await this.getSpaStatus();
    const actions = [];
    if (status.spaMode) actions.push('spa-mode');
    if (status.spaHeater) actions.push('spa-heater');
    if (status.jetPump) actions.push('jet-pump');
    if (status.filterPump) actions.push('filter-pump');

    for (const device of actions) {
      try {
        await this.toggleDevice(device);
        await new Promise(r => setTimeout(r, 1000));
      } catch (e) {
        console.error(`Failed to turn off ${device}:`, e.message);
      }
    }
    if (status.spaMode) {
      usageLogger.endSession();
    }
  }
}

export default new IaqualinkService();
