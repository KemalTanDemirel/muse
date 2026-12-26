import React, { useState, useEffect } from 'react';
import { Server, X, AlertCircle, Loader2, LogOut, Wifi, FolderOpen } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { pingServer } from '../services/jellyfin';
import { UpdateCheckRow } from './UpdateStatus';

export default function LoginModal() {
  const {
    isLoginModalOpen,
    setIsLoginModalOpen,
    isConnected,
    serverUrl: currentServer,
    username: currentUser,
    login,
    logout,
    isLoading
  } = useAuth();

  const [serverUrl, setServerUrl] = useState(currentServer || 'http://localhost:8096');
  const [username, setUsername] = useState(currentUser || '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [pingState, setPingState] = useState(null); // null | 'loading' | 'ok' | 'fail'
  const [pingInfo, setPingInfo] = useState('');

  useEffect(() => {
    if (isLoginModalOpen) {
      setServerUrl(currentServer || 'http://localhost:8096');
      setUsername(currentUser || '');
      setError('');
    }
  }, [isLoginModalOpen, currentServer, currentUser]);

  const handleTestServer = async () => {
    if (!serverUrl.trim()) { setError('Sunucu adresi girin.'); return; }
    setPingState('loading'); setPingInfo(''); setError('');
    try {
      const info = await pingServer(serverUrl);
      setPingState('ok');
      setPingInfo(`${info.ServerName || 'Jellyfin'} v${info.Version || ''}`.trim());
    } catch (e) {
      setPingState('fail');
      setPingInfo(e.message);
    }
  };

  if (!isLoginModalOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const res = await login(serverUrl, username, password);
    if (!res.success) {
      setError(res.error || 'Bağlantı kurulamadı. Sunucu adresinizi (IP/Domain) ve bilgilerinizi kontrol edin.');
    }
  };

  return (
    <div className="modal-backdrop" onClick={() => setIsLoginModalOpen(false)}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button
            className="nav-history-btn"
            onClick={() => setIsLoginModalOpen(false)}
            title="Kapat"
          >
            <X size={18} />
          </button>
        </div>

        <div style={{ textAlign: 'center', marginBottom: '16px' }}>
          <div
            style={{
              width: '56px',
              height: '56px',
              borderRadius: '50%',
              background: 'rgba(30, 215, 96, 0.15)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#1ed760',
              marginBottom: '12px',
            }}
          >
            <Server size={28} />
          </div>
          <h2 className="modal-title">Jellyfin Sunucu Bağlantısı</h2>
          <p className="modal-subtitle">
            Ev sunucunuzdaki müzik arşivini Muse masaüstü uygulamanıza bağlayın.
          </p>
        </div>

        {error && (
          <div
            style={{
              background: 'rgba(232, 17, 35, 0.15)',
              border: '1px solid rgba(232, 17, 35, 0.4)',
              color: '#ff6b6b',
              padding: '10px 14px',
              borderRadius: '6px',
              fontSize: '13px',
              marginBottom: '16px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <AlertCircle size={18} flexShrink={0} />
            <span>{error}</span>
          </div>
        )}

        {isConnected ? (
          <div style={{ textAlign: 'center', padding: '16px 0' }}>
            <div
              style={{
                background: 'rgba(30, 215, 96, 0.15)',
                border: '1px solid rgba(30, 215, 96, 0.3)',
                padding: '16px',
                borderRadius: '8px',
                marginBottom: '20px',
              }}
            >
              <div style={{ color: '#1ed760', fontWeight: 700, fontSize: '15px', marginBottom: '4px' }}>
                ✓ Jellyfin Sunucusuna Bağlı
              </div>
              <div style={{ fontSize: '13px', color: '#ccc' }}>Kullanıcı: <b>{currentUser}</b></div>
              <div style={{ fontSize: '12px', color: '#888', marginTop: '2px' }}>{currentServer}</div>
            </div>

            <button
              type="button"
              className="btn-secondary"
              onClick={logout}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
            >
              <LogOut size={16} />
              <span>Oturumu Kapat / Sunucuyu Değiştir</span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label className="form-label">Jellyfin Sunucu Adresi</label>
              <div style={{ display:'flex', gap:'8px' }}>
                <input
                  type="text"
                  className="form-input"
                  placeholder="http://192.168.1.100:8096 veya https://jellyfin.domain"
                  value={serverUrl}
                  onChange={(e) => { setServerUrl(e.target.value); setPingState(null); }}
                  required
                  style={{ flex:1 }}
                />
                <button type="button" onClick={handleTestServer} disabled={pingState==='loading'} style={{ background: pingState==='ok' ? '#1ed760' : pingState==='fail' ? '#e81123' : '#2a2a2a', color: pingState ? '#fff' : '#a7a7a7', border:'1px solid rgba(255,255,255,0.1)', borderRadius:'6px', padding:'0 14px', fontSize:'12px', fontWeight:700, cursor:'pointer', display:'flex', alignItems:'center', gap:'6px', whiteSpace:'nowrap' }}>
                  {pingState==='loading' ? <Loader2 size={14} className="spin" /> : <Wifi size={14} />}
                  {pingState==='ok' ? 'Bağlı' : pingState==='fail' ? 'Hata' : 'Test Et'}
                </button>
              </div>
              {pingState==='ok' && <div style={{ fontSize:'11px', color:'#1ed760', marginTop:'4px' }}>✓ {pingInfo} - Sunucuya erişilebiliyor</div>}
              {pingState==='fail' && <div style={{ fontSize:'11px', color:'#ff6b6b', marginTop:'4px' }}>✗ {pingInfo}</div>}
              <div style={{ fontSize:'11px', color:'#666', marginTop:'4px' }}>Örnek: http://192.168.1.169:8096</div>
            </div>

            <div className="form-group">
              <label className="form-label">Kullanıcı Adı</label>
              <input
                type="text"
                className="form-input"
                placeholder="Jellyfin kullanıcı adı"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label">Şifre</label>
              <input
                type="password"
                className="form-input"
                placeholder="Şifreniz (varsa)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <button type="submit" className="btn-primary" disabled={isLoading}>
              {isLoading ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
                  <Loader2 size={18} className="spin" />
                  <span>Bağlanılıyor...</span>
                </div>
              ) : (
                'Jellyfin Sunucusuna Bağlan'
              )}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setIsLoginModalOpen(false)}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', marginTop: '12px' }}
            >
              <FolderOpen size={15} />
              <span>Jellyfin olmadan devam et (Yerel Klasör)</span>
            </button>
          </form>
        )}

        <div style={{ marginTop: '20px', paddingTop: '16px', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
          <UpdateCheckRow />
        </div>
      </div>
    </div>
  );
}
