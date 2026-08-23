import React, { createContext, useContext, useState, useEffect } from 'react';
import { Storage } from '../services/storage';
import { authenticateUser } from '../services/jellyfin';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [serverUrl, setServerUrl] = useState('');
  const [token, setToken] = useState('');
  const [userId, setUserId] = useState('');
  const [username, setUsername] = useState('');
  const [isConnected, setIsConnected] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);

  useEffect(() => {
    // Check saved Jellyfin session
    const saved = Storage.getServerConfig();
    if (saved && saved.token && saved.serverUrl) {
      setServerUrl(saved.serverUrl);
      setToken(saved.token);
      setUserId(saved.userId);
      setUsername(saved.username);
      setIsConnected(true);
      setIsLoginModalOpen(false);
      setIsLoading(false);
    } else {
      // Prompt user to connect to their Jellyfin server
      setIsConnected(false);
      setIsLoginModalOpen(true);
      setIsLoading(false);
    }
  }, []);

  const login = async (url, user, pass) => {
    setIsLoading(true);
    try {
      const data = await authenticateUser(url, user, pass);
      setServerUrl(data.serverUrl);
      setToken(data.token);
      setUserId(data.userId);
      setUsername(data.username);
      setIsConnected(true);
      Storage.saveServerConfig(data);
      setIsLoginModalOpen(false);
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message };
    } finally {
      setIsLoading(false);
    }
  };

  const logout = () => {
    Storage.clearServerConfig();
    setServerUrl('');
    setToken('');
    setUserId('');
    setUsername('');
    setIsConnected(false);
    setIsLoginModalOpen(true);
  };

  return (
    <AuthContext.Provider
      value={{
        serverUrl,
        token,
        userId,
        username,
        isConnected,
        isLoading,
        isLoginModalOpen,
        setIsLoginModalOpen,
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
