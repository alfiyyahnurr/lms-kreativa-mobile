import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import storage from '../services/storage';
import { api, setAuthToken, resetApiClientState, registerUnauthorizedHandler } from '../services/api';
import { signOutNativeGoogle } from '../services/googleAuth';
import { StudentProfile } from '../types';

export interface AuthContextType {
  isAuthenticated: boolean;
  isLoading: boolean;
  userToken: string | null;
  studentUser: Partial<StudentProfile> | null;
  hasLoggedOut: boolean;
  sessionVersion: number;
  sessionMessage: string | null;
  clearSessionMessage: () => void;
  setHasLoggedOut: (val: boolean) => void;
  loginWithGoogle: (tokenOrPayload?: any) => Promise<any>;
  saveSession: (token: string, profile: Partial<StudentProfile>) => Promise<void>;
  logout: () => Promise<void>;
  restoreSession: () => Promise<boolean>;
}

const AuthContext = createContext<AuthContextType>({
  isAuthenticated: false,
  isLoading: true,
  userToken: null,
  studentUser: null,
  hasLoggedOut: false,
  sessionVersion: 0,
  sessionMessage: null,
  clearSessionMessage: () => {},
  setHasLoggedOut: () => {},
  loginWithGoogle: async () => {},
  saveSession: async () => {},
  logout: async () => {},
  restoreSession: async () => false,
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [userToken, setUserToken] = useState<string | null>(null);
  const [studentUser, setStudentUser] = useState<Partial<StudentProfile> | null>(null);
  const [hasLoggedOut, setHasLoggedOut] = useState<boolean>(false);
  const [sessionVersion, setSessionVersion] = useState<number>(0);
  const [sessionMessage, setSessionMessage] = useState<string | null>(null);
  const isAuthenticatedRef = useRef<boolean>(false);
  isAuthenticatedRef.current = isAuthenticated;

  const clearSessionMessage = useCallback(() => {
    setSessionMessage(null);
  }, []);

  const restoreSession = async (): Promise<boolean> => {
    try {
      console.log('[Auth] Checking saved session at startup...');
      const savedToken = await storage.getAuthToken();
      const savedProfile = await storage.getStudentSession();

      if (savedToken) {
        setUserToken(savedToken);
        setAuthToken(savedToken);
        if (savedProfile) {
          setStudentUser(savedProfile);
        }
        setIsAuthenticated(true);
        console.log(`[Auth] Active session found for user: ${savedProfile?.fullName || savedProfile?.email || 'Student'}`);
        if (savedProfile) {
          console.log('[Auth Session Data]', JSON.stringify(savedProfile, null, 2));
        }
        return true;
      }
      console.log('[Auth] No saved session found at startup.');
      setIsAuthenticated(false);
      return false;
    } catch (err: any) {
      console.error('[Auth Error] Error restoring session:', err?.message || err);
      setIsAuthenticated(false);
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    restoreSession();
  }, []);

  const saveSession = async (token: string, profile: Partial<StudentProfile>) => {
    try {
      console.log(`[Auth] Persisting session to storage for: ${profile?.fullName || profile?.email || 'Student'}`);
      console.log('[Auth Session Data]', JSON.stringify(profile, null, 2));

      // Always purge any leftover API in-memory state & disk cache from previous account
      resetApiClientState();
      await storage.clearAllCache();

      await storage.setAuthToken(token);
      await storage.setStudentSession(profile);
      setAuthToken(token);
      setUserToken(token);
      setStudentUser(profile);
      setHasLoggedOut(false);
      setSessionMessage(null);
      setSessionVersion((v) => v + 1);
      setIsAuthenticated(true);
      console.log(`[Auth] Session successfully persisted for: ${profile?.fullName || profile?.email || 'Student'}`);
    } catch (err: any) {
      console.error('[Auth Error] Failed to persist session:', err?.message || err);
    }
  };

  const loginWithGoogle = async (tokenOrPayload?: any) => {
    const authResult = await api.auth.loginWithGoogle(tokenOrPayload);
    if (authResult?.accessToken) {
      const token = authResult.accessToken;
      const profileData: Partial<StudentProfile> = {
        studentId: authResult.studentId || authResult.user?.studentId,
        userId: authResult.userId || authResult.user?.userId,
        schoolId: authResult.schoolId || authResult.user?.schoolId,
        fullName: authResult.user?.fullName || '',
        email: authResult.user?.email || '',
        role: authResult.user?.role || 'student',
      };

      // Persist token and session to local storage
      await saveSession(token, profileData);
      return authResult;
    }
    throw new Error('Failed to retrieve authentication token.');
  };

  const performLocalLogout = useCallback(async (expiredMessage: string | null = null) => {
    await signOutNativeGoogle();
    resetApiClientState();
    await storage.clearAllSession();
    setUserToken(null);
    setStudentUser(null);
    setHasLoggedOut(true);
    setSessionMessage(expiredMessage);
    setSessionVersion((v) => v + 1);
    setIsAuthenticated(false);
  }, []);

  const logout = useCallback(async () => {
    try {
      await fetch('https://learn.kreativaglobal.sch.id/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
      });
    } catch {
      // Ignore background logout network errors
    }
    await performLocalLogout(null);
    console.log('[Auth] User logged out successfully. Session and all caches cleared.');
  }, [performLocalLogout]);

  // Register global HTTP 401 handler so expired sessions automatically redirect to Login
  useEffect(() => {
    registerUnauthorizedHandler(() => {
      if (!isAuthenticatedRef.current) return;
      console.log('[Auth] Detected HTTP 401 while authenticated — forcing clean logout.');
      void performLocalLogout('Sesi kamu telah berakhir. Silakan login kembali.');
    });
    return () => {
      registerUnauthorizedHandler(null);
    };
  }, [performLocalLogout]);

  return (
    <AuthContext.Provider
      value={{
        isAuthenticated,
        isLoading,
        userToken,
        studentUser,
        hasLoggedOut,
        sessionVersion,
        sessionMessage,
        clearSessionMessage,
        setHasLoggedOut,
        loginWithGoogle,
        saveSession,
        logout,
        restoreSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
export default AuthContext;
