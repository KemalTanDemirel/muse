import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { SettingsProvider } from './context/SettingsContext';
import { ToastProvider } from './context/ToastContext';
import { PlaylistProvider } from './context/PlaylistContext';
import { PlayerProvider } from './context/PlayerContext';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AuthProvider>
      <SettingsProvider>
        <ToastProvider>
          <PlaylistProvider>
            <PlayerProvider>
              <App />
            </PlayerProvider>
          </PlaylistProvider>
        </ToastProvider>
      </SettingsProvider>
    </AuthProvider>
  </React.StrictMode>
);
