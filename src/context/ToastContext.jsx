import React, { createContext, useContext, useState, useCallback } from 'react';

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null);

  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 2500);
  }, []);

  return (
    <ToastContext.Provider value={{ toast, showToast }}>
      {children}
      {toast && (
        <div style={{
          position: 'fixed', bottom: '100px', left: '50%', transform: 'translateX(-50%)',
          background: toast.type === 'success' ? '#1ed760' : '#e81123',
          color: toast.type === 'success' ? '#000' : '#fff',
          padding: '12px 20px', borderRadius: '24px', fontSize: '13px', fontWeight: 700,
          boxShadow: '0 8px 24px rgba(0,0,0,0.5)', zIndex: 3000,
          display: 'flex', alignItems: 'center', gap: '8px',
          animation: 'slideUp 0.3s ease'
        }}>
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
