import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './App.css';

window.onerror = (message, source, lineno, colno, error) => {
  const msg = `[ONERROR] ${message} at ${source}:${lineno}:${colno}`;
  window.electronAPI?.writeRendererLog(msg);
  if (error instanceof Error) {
    window.electronAPI?.writeRendererLog(error.stack || error.message);
  }
};

window.onunhandledrejection = (event) => {
  const reason = event.reason instanceof Error ? event.reason.message : String(event.reason);
  window.electronAPI?.writeRendererLog(`[UNHANDLED] ${reason}`);
};

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
