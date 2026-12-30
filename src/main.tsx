import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter/index.css';
import '@fontsource-variable/montserrat/index.css';
import '@fontsource-variable/caveat/index.css';
import './index.css';
import App from './App';
import { largeText } from './lib/textSize';
import { dress } from './lib/theme';
import ErrorBoundary from './components/ErrorBoundary';

// No bar about installing, least of all during an interview. The browser's own menu still offers it.
window.addEventListener('beforeinstallprompt', (e) => e.preventDefault());

// The front page has a sky of its own: say so before the first picture.
if (window.location.pathname === '/') document.documentElement.classList.add('night');

dress();
if (largeText()) document.documentElement.classList.add('large-text');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
