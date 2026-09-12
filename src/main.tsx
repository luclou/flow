import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { AuthProvider } from './lib/auth-provider';
import { ThemeProvider } from './lib/theme-provider';
import { EncryptionProvider } from './lib/encryption-provider';
import { PlanningProvider } from './lib/planning-provider';
import { BrowserRouter } from 'react-router-dom';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <BrowserRouter>
        <AuthProvider>
          <PlanningProvider>
          <EncryptionProvider>
            <App />
          </EncryptionProvider>
        </PlanningProvider>
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  </StrictMode>,
);
