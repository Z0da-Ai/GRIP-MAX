import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import './index.css';

// Register Service Worker so Grip cold-reloads reliably even completely offline
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  registerSW({
    immediate: true,
    onRegisterError(error) {
      console.warn('[Grip PWA] Service worker registration skipped:', error);
    },
  });
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary scope="root" sectionName="Grip">
    <App />
  </AppErrorBoundary>
);
