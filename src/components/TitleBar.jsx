import React, { useState, useEffect } from 'react';
import { Minus, Square, Copy, X, Radio } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function TitleBar() {
  const [isMaximized, setIsMaximized] = useState(false);
  const { isConnected, setIsLoginModalOpen } = useAuth();

  useEffect(() => {
    if (window.electronAPI?.isMaximized) {
      window.electronAPI.isMaximized().then(setIsMaximized);
    }
    if (window.electronAPI?.onMaximizeChange) {
      return window.electronAPI.onMaximizeChange(setIsMaximized);
    }
  }, []);

  const handleMinimize = () => window.electronAPI?.minimize();
  const handleMaximize = () => window.electronAPI?.maximize();
  const handleClose = () => window.electronAPI?.close();

  return (
    <div className="titlebar">
      <div className="titlebar-brand">
        <Radio size={18} />
        <span>Muse</span>
        <span
          style={{
            fontSize: '10px',
            background: isConnected ? 'rgba(30, 215, 96, 0.2)' : 'rgba(232, 17, 35, 0.2)',
            color: isConnected ? '#1ed760' : '#ff6b6b',
            padding: '2px 6px',
            borderRadius: '4px',
            marginLeft: '6px',
            cursor: 'pointer'
          }}
          onClick={() => setIsLoginModalOpen(true)}
        >
          {isConnected ? 'Jellyfin Bağlı' : 'Bağlantı Gerekli'}
        </span>
      </div>

      <div className="titlebar-controls">
        <button className="titlebar-btn" onClick={handleMinimize} title="Küçült">
          <Minus size={14} />
        </button>
        <button className="titlebar-btn" onClick={handleMaximize} title={isMaximized ? "Geri Yükle" : "Büyüt"}>
          {isMaximized ? <Copy size={12} /> : <Square size={12} />}
        </button>
        <button className="titlebar-btn close" onClick={handleClose} title="Tepsiye Gizle">
          <X size={14} />
        </button>
      </div>
    </div>
  );
}
