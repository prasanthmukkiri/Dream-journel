import { useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getToken, setToken, clearToken } from '../utils/tokenStore';

export const useAuth = () => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadUser();
  }, []);

  const loadUser = async () => {
    try {
      const token = await getToken();
      const userData = await AsyncStorage.getItem('user');
      if (token && userData) {
        setUser(JSON.parse(userData));
      }
    } catch (_) {
    } finally {
      setLoading(false);
    }
  };

  const saveUser = async (userData, token) => {
    await setToken(token);
    await AsyncStorage.setItem('user', JSON.stringify(userData));
    setUser(userData);
  };

  const clearUser = async () => {
    await clearToken();
    await AsyncStorage.removeItem('user');
    setUser(null);
  };

  return { user, loading, saveUser, clearUser, setUser };
};
