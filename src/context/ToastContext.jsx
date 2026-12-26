import React, { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react';

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null);
  const timerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const showToast = useCallback((message, type = 'success') => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setToast({ message, type, key: Date.now() });
    timerRef.current = setTimeout(() => {
      setToast(null);
      timerRef.current = null;
    }, 2500);
  }, []);

  const palette = toast?.type === 'success'
    ? { bg: '#1ed760', color: '#000' }
    : toast?.type === 'info'
      ? { bg: '#2a2a2a', color: '#fff' }
      : { bg: '#e81123', color: '#fff' };

  return (
    <ToastContext.Provider value={{ toast, showToast }}>
      {children}
      {toast && (
        <div
          key={toast.key}
          style={{
            position: 'fixed', bottom: '100px', left: '50%', transform: 'translateX(-50%)',
            background: palette.bg,
            color: palette.color,
            padding: '12px 20px', borderRadius: '24px', fontSize: '13px', fontWeight: 700,
            boxShadow: '0 8px 24px rgba(0,0,0,0.5)', zIndex: 3000,
            display: 'flex', alignItems: 'center', gap: '8px',
            animation: 'slideUp 0.3s ease'
          }}
        >
          <span>{toast.message}</span>
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be within ToastProvider');
  return ctx;
}
