import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {iniciarDispositivo} from './api/dispositivo';
import './fontes.css';
import './index.css';

// Primeiro abre-se o que está guardado no dispositivo: o ecrã tem de mostrar logo o que falta enviar.
void iniciarDispositivo()
  .catch(() => undefined)
  .then(() => createRoot(document.getElementById('root')!).render(<App />));

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
