import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import { Projection } from './features/classroom-rewards/RewardStage';
import App from './App.tsx';
import './index.css';
import AuthGate from './features/auth/AuthGate.tsx';

const projectionId = new URLSearchParams(location.search).get('rewardProjection');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {projectionId ? <Projection id={projectionId} /> : <AuthGate><App /></AuthGate>}
  </StrictMode>,
);
