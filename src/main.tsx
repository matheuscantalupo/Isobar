import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/ibm-plex-sans/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/600.css';
import '@fontsource/jetbrains-mono/700.css';
import 'katex/dist/katex.min.css';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { registerIsobarServiceWorker } from './pwa/register';

registerIsobarServiceWorker();

createRoot(document.getElementById('root')!).render(<App />);
