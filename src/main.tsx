import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { AuthProvider } from './lib/auth-provider';
import { ThemeProvider } from './lib/theme-provider';
import { EncryptionProvider } from './lib/encryption-provider';
import { BrowserRouter } from 'react-router-dom';
import { UpdatePrompt } from './components/UpdatePrompt';

// Uma aba aberta antes de um deploy pede um ficheiro de uma vista que o deploy
// já apagou (cada build dá nomes novos). Em vez de uma vista em branco,
// recarrega — uma vez só, para não entrar em ciclo se o problema for outro.
window.addEventListener('vite:preloadError', (event) => {
  if (sessionStorage.getItem('flow-chunk-reload')) return;
  sessionStorage.setItem('flow-chunk-reload', '1');
  event.preventDefault();
  location.reload();
});
window.addEventListener('load', () => setTimeout(() => sessionStorage.removeItem('flow-chunk-reload'), 10_000));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <BrowserRouter>
        <AuthProvider>
          <EncryptionProvider>
            <App />
          </EncryptionProvider>
        </AuthProvider>
      </BrowserRouter>
      <UpdatePrompt />
    </ThemeProvider>
  </StrictMode>,
);
