import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { fetchCurrentUser, loginAdmin, logoutAdmin } from "../services/adminService";
import {
  clearAuthStorage,
  getStoredTokens,
  getStoredUser,
  setStoredTokens,
  setStoredUser,
} from "../services/authStorage";

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [user, setUser] = useState(() => getStoredUser());
  const [isAuthLoading, setIsAuthLoading] = useState(() => Boolean(getStoredTokens().access));

  const clearSession = useCallback(() => {
    clearAuthStorage();
    setUser(null);
  }, []);

  const refreshUser = useCallback(async () => {
    const { access } = getStoredTokens();
    if (!access) {
      setUser(null);
      setIsAuthLoading(false);
      return null;
    }

    setIsAuthLoading(true);
    try {
      const profile = await fetchCurrentUser();
      setStoredUser(profile);
      setUser(profile);
      return profile;
    } catch {
      clearSession();
      return null;
    } finally {
      setIsAuthLoading(false);
    }
  }, [clearSession]);

  useEffect(() => {
    if (getStoredTokens().access) {
      refreshUser();
    } else {
      setIsAuthLoading(false);
    }
  }, [refreshUser]);

  useEffect(() => {
    const handleExpired = () => {
      clearSession();
    };
    if (typeof window !== "undefined") {
      window.addEventListener("guestra:auth-expired", handleExpired);
      return () => window.removeEventListener("guestra:auth-expired", handleExpired);
    }
    return undefined;
  }, [clearSession]);

  const login = useCallback(async ({ username, password }) => {
    const data = await loginAdmin({ username, password });
    setStoredTokens({
      access: data.access,
      refresh: data.refresh,
    });
    setStoredUser(data.user);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    const { refresh } = getStoredTokens();
    try {
      if (refresh) {
        await logoutAdmin(refresh);
      }
    } catch {
      // Clear local session even if token was already invalidated server-side.
    } finally {
      clearSession();
    }
  }, [clearSession]);

  const hasCapability = useCallback(
    (capability) => {
      if (!user || !Array.isArray(user.permissions)) return false;
      return user.permissions.includes("full_access") || user.permissions.includes(capability);
    },
    [user]
  );

  const hasRole = useCallback(
    (...roles) => Boolean(user && roles.includes(user.role)),
    [user]
  );

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: Boolean(user && getStoredTokens().access),
      isAuthLoading,
      login,
      logout,
      refreshUser,
      hasCapability,
      hasRole,
    }),
    [user, isAuthLoading, login, logout, refreshUser, hasCapability, hasRole]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useAppContext() {
  return useContext(AppContext);
}
