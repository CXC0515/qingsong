import { useEffect } from 'react';
import App from '../App';
import AuthGate from '../features/auth/AuthGate';
import '../index.css';

function Workspace() {
  useEffect(() => {
    let last = Date.now(),
      sent = last;
    const active = () => {
      last = Date.now();
    };
    const events = ['keydown', 'pointerdown', 'wheel'];
    events.forEach((name) => window.addEventListener(name, active));
    const timer = setInterval(async () => {
      try {
        const touch = last > sent;
        const response = await fetch(
          '/api/devices/status',
          touch ? { method: 'POST', headers: { 'x-demo-csrf': '1' } } : { cache: 'no-store' },
        );
        if (response.ok) {
          const state = await response.json();
          if (!state.signedIn) location.replace('/');
          if (touch) sent = last;
        }
      } catch {
        /* Server enforces idle expiry even after disconnect. */
      }
    }, 15000);
    return () => {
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
