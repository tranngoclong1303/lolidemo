import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './index.css';
import Root from './app/Root';
import { BASENAME } from './app/api';
import { ToastHost } from './components/ui';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter basename={BASENAME}>
      <Root />
      <ToastHost />
    </BrowserRouter>
  </StrictMode>,
);
