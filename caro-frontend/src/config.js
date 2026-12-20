const isLocalhost =
  window.location.hostname === 'localhost' ||
  window.location.hostname === '127.0.0.1';

const getDevTunnelBackendUrl = () => {
  // Chuyển đổi URL dạng https://<id>-5173.<region>.devtunnels.ms -> https://<id>-8080.<region>.devtunnels.ms
  if (window.location.hostname.endsWith('.devtunnels.ms')) {
    return window.location.origin.replace(/-\d+\./, '-8080.');
  }
  return window.location.origin;
};

export const BACKEND_URL =
  import.meta.env.VITE_BACKEND_URL ||
  (isLocalhost ? 'http://localhost:8080' : getDevTunnelBackendUrl());

export const WS_URL = `${BACKEND_URL}/ws`;