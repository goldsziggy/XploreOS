import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles/gateway-tokens.css';
import './styles.css';
import './styles/gateway.css';
import App from './App';
import { TransportProvider } from './context/TransportContext';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <TransportProvider>
      <App />
    </TransportProvider>
  </React.StrictMode>
);
