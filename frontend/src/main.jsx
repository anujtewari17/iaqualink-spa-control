import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import BrowserCheck from './components/BrowserCheck';
import App from './App.jsx';
import './styles/main.css';

// Preserve existing invitations while removing the key before loading Turnstile.
const url = new URL(window.location.href);
if (url.searchParams.get('key')) {
  localStorage.setItem('accessKey', url.searchParams.get('key'));
  url.searchParams.delete('key');
  history.replaceState(history.state, '', url);
}
const Gate = import.meta.env.PROD ? BrowserCheck : React.Fragment;

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <Gate><App /></Gate>
    </BrowserRouter>
  </React.StrictMode>,
)
