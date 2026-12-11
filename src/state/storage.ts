import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import type { StateStorage } from 'zustand/middleware';

/** localStorage en web; @capacitor/preferences en nativo. */
export const appStorage: StateStorage = Capacitor.isNativePlatform()
  ? {
      getItem: async (key) => (await Preferences.get({ key })).value,
      setItem: async (key, value) => Preferences.set({ key, value }),
      removeItem: async (key) => Preferences.remove({ key }),
    }
  : {
      getItem: (key) => localStorage.getItem(key),
      setItem: (key, value) => localStorage.setItem(key, value),
      removeItem: (key) => localStorage.removeItem(key),
    };
