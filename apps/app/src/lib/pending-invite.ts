import AsyncStorage from '@react-native-async-storage/async-storage';

// An invite opened while signed out is remembered and redeemed after sign-up.
const KEY = 'openmedia.pendingInvite';

export const pendingInvite = {
  set: (code: string) => AsyncStorage.setItem(KEY, code),
  get: () => AsyncStorage.getItem(KEY),
  clear: () => AsyncStorage.removeItem(KEY),
};
