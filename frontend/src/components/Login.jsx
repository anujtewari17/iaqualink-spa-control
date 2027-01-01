import { Brand, Lake } from './SpaArt';
import React, { useState, useEffect } from 'react';
import { validateAccessKey } from '../services/spaAPI';

function Login({ onLogin }) {
  const [key, setKey] = useState('');
  const [error, setError] = useState('');

  const attemptLogin = async (k) => {
    try {
      await validateAccessKey(k);
      onLogin(k);
    } catch (err) {
      if (err.response?.data?.error === 'wifi_required') {
        onLogin(k);
        return;
      }
      setError(err.response?.status === 401 ? 'Invalid access key' : 'Unable to check access. Please try again.');
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (key.trim()) {
      attemptLogin(key.trim());
    }
  };

  useEffect(() => {
    setError('');
  }, [key]);

  return (
    <div className="login-screen">
      <form className="login-form" onSubmit={handleSubmit}>
        <div className="scenery"><Lake/><Brand/></div>
        <label htmlFor="access-key">Enter your access key</label>
        <input
          id="access-key" type="password" autoComplete="current-password"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder="Access key"
        />
        <button type="submit" className="btn-primary">Unlock</button>
        {error && <p className="error">{error}</p>}
      </form>
    </div>
  );
}

export default Login;
