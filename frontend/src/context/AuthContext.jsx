import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { api } from '../services/api';
import { socketService } from '../services/socket';

const AuthContext = createContext(null);

function hasValidCoordinates(latitude, longitude) {
  return Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(localStorage.getItem('zhh_token') || null);
  const [loading, setLoading] = useState(true);
  
  const [userLocation, setUserLocation] = useState(null);
  const [locationPermission, setLocationPermission] = useState('prompt'); // 'prompt', 'granted', 'denied'
  const [locationError, setLocationError] = useState('');
  const [notifications, setNotifications] = useState([]);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);

  // Request browser GPS location
  const requestLocation = useCallback(() => {
    if ('geolocation' in navigator) {
      setLocationError('');
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const loc = {
            lat: Number(pos.coords.latitude.toFixed(6)),
            lng: Number(pos.coords.longitude.toFixed(6)),
            address: 'Verified Device GPS Location',
            isManual: false
          };
          setUserLocation(loc);
          setLocationPermission('granted');

          // If logged in, update on server
          if (token) {
            api.updateLocation(loc.lat, loc.lng, loc.address).catch((err) => {
              const message = `GPS was captured but could not be saved to your account: ${err.message}`;
              console.error(message, err);
              setLocationError(message);
            });
          }
        },
        (err) => {
          const message = err.code === 1
            ? 'Location permission was denied. Allow location access in your browser settings and try again.'
            : `Unable to determine your location: ${err.message}`;
          console.warn(message, err);
          setLocationPermission('denied');
          setLocationError(message);
        },
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 }
      );
    } else {
      setLocationPermission('denied');
      setLocationError('This browser does not support GPS geolocation.');
    }
  }, [token]);

  // Set manual location (used when GPS is unavailable, denied, or for cross-testing)
  const setManualLocation = useCallback((lat, lng, address = 'Manual Selected Location') => {
    const latitude = Number(lat);
    const longitude = Number(lng);
    if (!hasValidCoordinates(latitude, longitude)) {
      setLocationError('Enter valid coordinates: latitude -90 to 90 and longitude -180 to 180.');
      return;
    }

    const loc = {
      lat: Number(latitude.toFixed(6)),
      lng: Number(longitude.toFixed(6)),
      address,
      isManual: true
    };
    setUserLocation(loc);
    setLocationPermission('granted');
    setLocationError('');
    if (token) {
      api.updateLocation(loc.lat, loc.lng, loc.address).catch((err) => {
        const message = `Location was selected but could not be saved to your account: ${err.message}`;
        console.error(message, err);
        setLocationError(message);
      });
    }
  }, [token]);

  // Fetch initial profile
  useEffect(() => {
    const init = async () => {
      if (token) {
        try {
          const data = await api.getMe();
          setUser(data.user);
          if (data.user.latitude != null && data.user.longitude != null) {
            setUserLocation({
              lat: data.user.latitude,
              lng: data.user.longitude,
              address: data.user.address || 'Registered Location',
              isManual: false
            });
          } else {
            setUserLocation(null);
          }
        } catch (err) {
          console.error('Session expired or invalid:', err);
          logout();
        }
      }
      setLoading(false);
    };

    init();
  }, [token]);

  useEffect(() => {
    if (user) {
      requestLocation();
    }
  }, [user, requestLocation]);

  // Connect socket and listen for live notifications
  useEffect(() => {
    if (user) {
      const socket = socketService.connect();
      socketService.joinUser(user.id);
      socketService.joinRole(user.role);

      // Load initial notifications
      api.getNotifications()
        .then((data) => {
          setNotifications(data.notifications || []);
          setUnreadNotifCount(data.unreadCount || 0);
        })
        .catch((err) => {
          console.error('Failed to load notifications:', err);
        });

      // Live incoming notification
      const handleNewNotification = (notif) => {
        setNotifications((prev) => [notif, ...prev]);
        setUnreadNotifCount((prev) => prev + 1);
      };

      socketService.on('notification:new', handleNewNotification);

      return () => {
        socketService.off('notification:new', handleNewNotification);
      };
    }
  }, [user]);

  const login = async (email, password, role) => {
    const res = await api.login(email, password, role);
    localStorage.setItem('zhh_token', res.token);
    setToken(res.token);
    setUser(res.user);
    if (res.user?.latitude != null && res.user?.longitude != null) {
      setUserLocation({
        lat: res.user.latitude,
        lng: res.user.longitude,
        address: res.user.address || 'User Location',
        isManual: false
      });
    } else {
      setUserLocation(null);
    }
    return res.user;
  };

  const register = async (formData) => {
    const res = await api.register({
      ...formData,
      latitude: userLocation?.lat ?? null,
      longitude: userLocation?.lng ?? null
    });
    localStorage.setItem('zhh_token', res.token);
    setToken(res.token);
    setUser(res.user);
    return res.user;
  };

  const logout = () => {
    localStorage.removeItem('zhh_token');
    setToken(null);
    setUser(null);
    setUserLocation(null);
    socketService.disconnect();
  };

  const markAllNotificationsRead = async () => {
    try {
      await api.markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
      setUnreadNotifCount(0);
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        userLocation,
        locationPermission,
        locationError,
        requestLocation,
        setManualLocation,
        setUserLocation,
        notifications,
        unreadNotifCount,
        markAllNotificationsRead,
        login,
        register,
        logout
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
