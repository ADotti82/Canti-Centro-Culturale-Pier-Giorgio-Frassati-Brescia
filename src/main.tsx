import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary.tsx';
import {initServiceWorker} from './lib/pwaUpdate.ts';
import './index.css';

// Register Service Worker for offline-first PWA updates without wiping user data
initServiceWorker();

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
