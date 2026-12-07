import { Platform, NativeModules } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEYS = {
  AUTH_TOKEN: 'kreativa_lms_auth_token',
  STUDENT_PROFILE: 'kreativa_lms_student_profile',
  SESSION_TIMESTAMP: 'kreativa_lms_session_timestamp',
  CACHE_KEYS_INDEX: 'kreativa_cache_keys_index',
};

const CACHE_PREFIX = 'kreativa_cache_';

// Direct native bridge in Expo Go (Android/iOS)
const RNC =
  NativeModules.RNCAsyncStorage ||
  NativeModules.RNC_AsyncSQLiteDBStorage ||
  NativeModules.PlatformLocalStorage;

const nativeMultiGet = (key: string): Promise<string | null> => {
  return new Promise((resolve) => {
    if (RNC?.multiGet) {
      RNC.multiGet([key], (errors: any, result: any) => {
        if (!errors && result && result[0]) {
          resolve(result[0][1]);
        } else {
          resolve(null);
        }
      });
    } else {
      resolve(null);
    }
  });
};

const nativeMultiSet = (key: string, value: string): Promise<void> => {
  return new Promise((resolve, reject) => {
    if (RNC?.multiSet) {
      RNC.multiSet([[key, value]], (errors: any) => {
        if (!errors) {
          resolve();
        } else {
          reject(errors[0]);
        }
      });
    } else {
      resolve();
    }
  });
};

const nativeMultiRemove = (key: string): Promise<void> => {
  return new Promise((resolve) => {
    if (RNC?.multiRemove) {
      RNC.multiRemove([key], () => resolve());
    } else {
      resolve();
    }
  });
};

const nativeMultiRemoveMany = (keys: string[]): Promise<void> => {
  if (!keys.length) return Promise.resolve();
  return new Promise((resolve) => {
    if (RNC?.multiRemove) {
      RNC.multiRemove(keys, () => resolve());
    } else {
      resolve();
    }
  });
};

const nativeGetAllKeys = (): Promise<string[]> => {
  return new Promise((resolve) => {
    if (RNC?.getAllKeys) {
      RNC.getAllKeys((errors: any, keys: any) => {
        if (!errors && Array.isArray(keys)) {
          resolve(keys.filter((k): k is string => typeof k === 'string'));
        } else {
          resolve([]);
        }
      });
    } else {
      resolve([]);
    }
  });
};

// In-memory fallback cache & tracked cache-key registry
const memoryStorage: Record<string, string> = {};
const trackedCacheKeys = new Set<string>();

export const storage = {
  async getItem(key: string): Promise<string | null> {
    try {
      if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        return window.localStorage.getItem(key);
      }
      // 1. Try standard AsyncStorage
      const val = await AsyncStorage.getItem(key);
      if (val !== null && val !== undefined) return val;

      // 2. Try direct native module
      if (RNC?.multiGet) {
        const nativeVal = await nativeMultiGet(key);
        if (nativeVal !== null && nativeVal !== undefined) return nativeVal;
      }

      return memoryStorage[key] || null;
    } catch {
      // 3. Fallback to direct native module if AsyncStorage threw
      if (RNC?.multiGet) {
        try {
          const nativeVal = await nativeMultiGet(key);
          if (nativeVal !== null) return nativeVal;
        } catch {
          // ignore
        }
      }
      return memoryStorage[key] || null;
    }
  },

  async setItem(key: string, value: string): Promise<void> {
    memoryStorage[key] = value;
    try {
      if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(key, value);
        return;
      }

      // Try AsyncStorage
      try {
        await AsyncStorage.setItem(key, value);
      } catch {
        // If AsyncStorage threw, save via direct native module
      }

      // Guarantee persistence through native module in Expo Go
      if (RNC?.multiSet) {
        await nativeMultiSet(key, value);
      }
    } catch {
      // Stored in memoryStorage as fallback
    }
  },

  async removeItem(key: string): Promise<void> {
    delete memoryStorage[key];
    try {
      if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(key);
        return;
      }
      try {
        await AsyncStorage.removeItem(key);
      } catch {
        // ignore
      }
      if (RNC?.multiRemove) {
        await nativeMultiRemove(key);
      }
    } catch {
      // Memory storage removed
    }
  },

  async clear(): Promise<void> {
    try {
      await this.clearAllCache();
      Object.keys(memoryStorage).forEach((k) => delete memoryStorage[k]);
      const sessionKeys = [
        STORAGE_KEYS.AUTH_TOKEN,
        STORAGE_KEYS.STUDENT_PROFILE,
        STORAGE_KEYS.SESSION_TIMESTAMP,
      ];
      if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        sessionKeys.forEach((k) => window.localStorage.removeItem(k));
        return;
      }
      await Promise.all(
        sessionKeys.map((k) => AsyncStorage.removeItem(k).catch(() => {}))
      );
      if (RNC?.multiRemove) {
        await nativeMultiRemoveMany(sessionKeys);
      }
    } catch {
      // Ignore clear errors
    }
  },

  // --- Specialized Session Helpers ---
  async getAuthToken(): Promise<string | null> {
    const token = await this.getItem(STORAGE_KEYS.AUTH_TOKEN);
    if (!token || typeof token !== 'string') return null;
    const trimmed = token.trim();
    if (trimmed === '' || trimmed === 'null' || trimmed === 'undefined') {
      return null;
    }
    return trimmed;
  },

  async setAuthToken(token: string): Promise<void> {
    return this.setItem(STORAGE_KEYS.AUTH_TOKEN, token);
  },

  async removeAuthToken(): Promise<void> {
    return this.removeItem(STORAGE_KEYS.AUTH_TOKEN);
  },

  async getStudentSession(): Promise<any | null> {
    const raw = await this.getItem(STORAGE_KEYS.STUDENT_PROFILE);
    if (!raw || typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (trimmed === '' || trimmed === 'null' || trimmed === 'undefined') {
      return null;
    }
    try {
      const parsed = JSON.parse(trimmed);
      if (!parsed || (!parsed.email && !parsed.studentId && !parsed.userId)) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  },

  async setStudentSession(profile: any): Promise<void> {
    await this.setItem(STORAGE_KEYS.STUDENT_PROFILE, JSON.stringify(profile));
    await this.setItem(STORAGE_KEYS.SESSION_TIMESTAMP, String(Date.now()));
  },

  async clearAllCache(): Promise<void> {
    const keysToRemove = new Set<string>();

    // 1. Collect from in-memory registry & memoryStorage
    trackedCacheKeys.forEach((k) => keysToRemove.add(k));
    Object.keys(memoryStorage).forEach((k) => {
      if (k.startsWith(CACHE_PREFIX)) {
        keysToRemove.add(k);
        delete memoryStorage[k];
      }
    });
    trackedCacheKeys.clear();

    // 2. Collect from persisted key index (belt-and-suspenders fallback)
    try {
      const rawIndex = await this.getItem(STORAGE_KEYS.CACHE_KEYS_INDEX);
      if (rawIndex) {
        const parsed = JSON.parse(rawIndex);
        if (Array.isArray(parsed)) {
          parsed.forEach((k) => {
            if (typeof k === 'string' && k.startsWith(CACHE_PREFIX)) {
              keysToRemove.add(k);
            }
          });
        }
      }
    } catch {
      // ignore index parse errors
    }

    keysToRemove.add(STORAGE_KEYS.CACHE_KEYS_INDEX);
    delete memoryStorage[STORAGE_KEYS.CACHE_KEYS_INDEX];

    // 3. Collect & remove from Web localStorage
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      try {
        for (let i = 0; i < window.localStorage.length; i++) {
          const k = window.localStorage.key(i);
          if (k && k.startsWith(CACHE_PREFIX)) {
            keysToRemove.add(k);
          }
        }
        keysToRemove.forEach((k) => {
          try {
            window.localStorage.removeItem(k);
          } catch {
            // ignore
          }
        });
      } catch {
        // ignore
      }
      return;
    }

    // 4. Collect from AsyncStorage & Expo Go native SQLite bridge
    try {
      const asyncKeys = await AsyncStorage.getAllKeys();
      if (Array.isArray(asyncKeys)) {
        asyncKeys.forEach((k) => {
          if (typeof k === 'string' && k.startsWith(CACHE_PREFIX)) {
            keysToRemove.add(k);
          }
        });
      }
    } catch {
      // ignore
    }

    try {
      const nativeKeys = await nativeGetAllKeys();
      nativeKeys.forEach((k) => {
        if (k.startsWith(CACHE_PREFIX)) {
          keysToRemove.add(k);
        }
      });
    } catch {
      // ignore
    }

    const removalList = Array.from(keysToRemove);
    if (removalList.length === 0) return;

    // 5. Remove from both AsyncStorage and native SQLite bridge
    await Promise.all(
      removalList.map((k) => AsyncStorage.removeItem(k).catch(() => {}))
    );

    try {
      if (RNC?.multiRemove) {
        await nativeMultiRemoveMany(removalList);
      }
    } catch {
      // ignore
    }
  },

  async clearAllSession(): Promise<void> {
    // 1. Wipe all persistent & in-memory kreativa_cache_* entries first
    await this.clearAllCache();

    // 2. Wipe in-memory session storage immediately
    delete memoryStorage[STORAGE_KEYS.AUTH_TOKEN];
    delete memoryStorage[STORAGE_KEYS.STUDENT_PROFILE];
    delete memoryStorage[STORAGE_KEYS.SESSION_TIMESTAMP];

    // 3. Overwrite with empty string in native SQLite so no stale value lingers
    try {
      if (RNC?.multiSet) {
        await nativeMultiSet(STORAGE_KEYS.AUTH_TOKEN, '');
        await nativeMultiSet(STORAGE_KEYS.STUDENT_PROFILE, '');
        await nativeMultiSet(STORAGE_KEYS.SESSION_TIMESTAMP, '');
      }
    } catch {
      // ignore
    }

    // 4. Remove keys from native storage and AsyncStorage
    await this.removeItem(STORAGE_KEYS.AUTH_TOKEN);
    await this.removeItem(STORAGE_KEYS.STUDENT_PROFILE);
    await this.removeItem(STORAGE_KEYS.SESSION_TIMESTAMP);
  },

  async getCacheOwnerKey(sessionOverride?: any): Promise<string | null> {
    try {
      const session = sessionOverride ?? (await this.getStudentSession());
      if (!session || typeof session !== 'object') return null;

      const rawStudentId = session.studentId;
      if (rawStudentId != null) {
        const sid = String(rawStudentId).trim();
        if (sid && sid !== '0' && sid !== 'default' && sid !== 'null' && sid !== 'undefined') {
          return sid;
        }
      }

      const rawUserId = session.userId;
      if (rawUserId != null) {
        const uid = String(rawUserId).trim();
        if (uid && uid !== '0' && uid !== 'default' && uid !== 'null' && uid !== 'undefined') {
          return uid;
        }
      }

      const rawEmail = typeof session.email === 'string' ? session.email.trim().toLowerCase() : '';
      if (rawEmail) {
        return rawEmail;
      }

      return null;
    } catch {
      return null;
    }
  },

  // --- Stale-While-Revalidate Caching Helpers ---
  async getCache<T>(key: string): Promise<T | null> {
    try {
      const raw = await this.getItem(key);
      if (!raw || typeof raw !== 'string') return null;
      const trimmed = raw.trim();
      if (!trimmed || trimmed === 'null' || trimmed === 'undefined') return null;
      return JSON.parse(trimmed) as T;
    } catch {
      return null;
    }
  },

  async setCache<T>(key: string, data: T): Promise<void> {
    try {
      if (data === null || data === undefined) {
        trackedCacheKeys.delete(key);
        await this.removeItem(key);
        return;
      }
      await this.setItem(key, JSON.stringify(data));
      if (key.startsWith(CACHE_PREFIX) && key !== STORAGE_KEYS.CACHE_KEYS_INDEX) {
        if (!trackedCacheKeys.has(key)) {
          trackedCacheKeys.add(key);
          try {
            await this.setItem(
              STORAGE_KEYS.CACHE_KEYS_INDEX,
              JSON.stringify(Array.from(trackedCacheKeys))
            );
          } catch {
            // ignore index write failure
          }
        }
      }
    } catch (err) {
      console.warn('[Storage setCache Error]', err);
    }
  },

  async removeCache(key: string): Promise<void> {
    return this.removeItem(key);
  },
};

export default storage;

