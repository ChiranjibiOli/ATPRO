import type { AuthUser, UserRole } from './client.ts';

type SecureStorage = {
  getItemAsync: (key: string) => Promise<string | null>;
  setItemAsync: (key: string, token: string) => Promise<void>;
  deleteItemAsync: (key: string) => Promise<void>;
};

// Expo Go may host several projects. Never read the old combined app's token.
export function sessionStore(storage: SecureStorage, app: UserRole) {
  const key = 'atpro.' + app + '.session.v1';
  return {
    get: () => storage.getItemAsync(key),
    save: (token: string) => storage.setItemAsync(key, token),
    clear: () => storage.deleteItemAsync(key),
  };
}
export function matchesApp(user: AuthUser, app: UserRole) {
  return user?.role === app;
}
