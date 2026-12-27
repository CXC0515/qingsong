import { useEffect } from 'react';
import App from '../App';
import AuthGate from '../features/auth/AuthGate';
import '../index.css';

function Workspace() {
  useEffect(() => {
    sessionStorage.setItem('workspace', '1');
    let idle = 15;
    let last = Date.now(),
      sent = last;
    const active = () => {
      last = Date.now();
    };
    const events = ['keydown', 'pointerdown', 'wheel'];
    const logout = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('tools-auth') : null;
    if (logout)
      logout.onmessage = () => {
        sessionStorage.removeItem('workspace');
        location.replace('/');
      };
    events.forEach((name) => window.addEventListener(name, active));
    const timer = setInterval(async () => {
      if (Date.now() - last >= idle * 60000) {
        sessionStorage.removeItem('workspace');
        location.replace('/');
        return;
      }
      try {
        const touch = last > sent;
        const response = await fetch(
          '/api/devices/status',
          touch ? { method: 'POST', headers: { 'x-demo-csrf': '1' } } : { cache: 'no-store' },
        );
        if (response.ok) {
          const state = await response.json();
          if (!state.signedIn) {
            sessionStorage.removeItem('workspace');
            location.replace('/');
          }
          if (state.idle) idle = state.idle;
          if (touch) sent = last;
        }
      } catch {
        /* Server enforces idle expiry even after disconnect. */
      }
    }, 15000);
    return () => {
      logout?.close();
      clearInterval(timer);
      events.forEach((name) => window.removeEventListener(name, active));
    };
  }, []);
  return <App />;
}
export default function Teacher({ activation }: { activation: boolean }) {
  return (
    <AuthGate internal activation={activation}>
      <Workspace />
    </AuthGate>
  );
}
