import { BottomNav } from './components/BottomNav';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, StatusBar, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import { Manrope_500Medium, Manrope_700Bold, Manrope_800ExtraBold } from '@expo-google-fonts/manrope';
import * as SecureStore from 'expo-secure-store';
import { ApiError, me, logout, type AuthUser, type LoginResult, type UserRole } from './auth/client';
import { matchesApp, sessionStore } from './auth/session';
import { Context, type Screen } from './navigation';
import { c, s } from './components/ui';
import { AccountScreen } from './screens/AccountScreen';

// The executable supplies its own entry and workspace. A session can only unlock
// that workspace. There is no runtime routing between applications.
type Props = {
  app: UserRole;
  welcomeColor: string;
  listener?: React.ReactNode;
  documents?: React.ComponentType<import('./components/DocumentPhotos').DocumentProps>;
  entry: (page: Screen) => React.ReactNode;
  workspace: (page: Screen) => React.ReactNode;
};
export function AppShell({ app, welcomeColor, entry, workspace, listener,documents }: Props) {
  const store = React.useMemo(() => sessionStore(SecureStore, app), [app]);
  const [fonts, fontError] = useFonts({ Manrope_500Medium, Manrope_700Bold, Manrope_800ExtraBold });
  const [stack, setStack] = useState<Screen[]>([{ name: 'home' }]);
  const [session, setSession] = useState<{ user: AuthUser; token: string } | null>(null);
  const [ready, setReady] = useState(false),
    [notice, setNotice] = useState('');
  const page = stack[stack.length - 1],
    user = session?.user ?? null,
    token = session?.token ?? '';
  const go = (next: Screen) => {
    setNotice('');
    setStack((p) => [...p, next]);
  };
  const replace = (next: Screen) => {
    setNotice('');
    setStack((p) => [...p.slice(0, -1), next]);
  };
  const back = () => {
    setNotice('');
    setStack((p) => (p.length > 1 ? p.slice(0, -1) : p));
  };
  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stack.length <= 1) return false;
      back();
      return true;
    });
    return () => listener.remove();
  }, [stack.length]);
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const saved = await store.get();
        if (saved) {
          const { user } = await me(saved);
          if (!matchesApp(user, app)) {
            await store.clear();
            return;
          }
          if (active) {
            setSession({ user, token: saved });
            setStack([{ name: 'dashboard' }]);
          }
        }
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) await store.clear().catch(() => {});
        else if (active) setNotice('Could not restore your session. Check your connection and sign in.');
      } finally {
        if (active) setReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [app, store]);
  async function login(result: LoginResult, onboarding=false) {
    if (!matchesApp(result.user, app)) {
      await logout(result.token).catch(() => {});
      throw new Error('This account belongs to another ATPRO app.');
    }
    try {
      await store.save(result.token);
    } catch {
      await logout(result.token).catch(() => {});
      throw new Error('Could not save a secure session on this device.');
    }
    setNotice('');
    setSession(result);
    setStack(onboarding?[{ name:'dashboard' },{name:'profile'}]:[{ name: 'dashboard' }]);
  }
  function expired() {
    void store.clear().catch(() => {});
    setSession(null);
    setNotice('Your session expired. Please sign in again.');
    setStack(app === 'admin' ? [{ name: 'home' }] : [{ name: 'home' }, { name: 'login' }]);
  }
  async function signOut() {
    let warning = '';
    try {
      await logout(token);
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401))
        warning = 'Signed out on this phone. The server could not confirm revocation.';
    }
    await store.clear();
    setSession(null);
    setNotice(warning);
    setStack([{ name: 'home' }]);
  }
  const welcome = page.name === 'home' && !user;
  return (
    <SafeAreaProvider>
      <SafeAreaView
        style={[s.grow, { backgroundColor: welcome ? welcomeColor : c.paper }]}
        edges={['top', 'left', 'right']}
      >
        <StatusBar barStyle={welcome && app === 'admin' ? 'light-content' : 'dark-content'} />
        <SafeAreaView edges={['bottom']} style={[s.grow, { backgroundColor: c.paper }]}>
          <Context.Provider
            value={{
              page,
              user,
              token,
              go,
              replace,
              back,
              app,
              login,
              expired,
              signOut,
              notice,
            }}
          >
            {ready && user ? listener : null}
            {ready && (fonts || fontError) ? (
              <View style={s.grow} key={page.name + stack.length + ('id' in page ? page.id : '')}>
                {!user ? entry(page) : page.name === 'profile' ? <AccountScreen documents={documents}/> : workspace(page)}
              </View>
            ) : (
              <ActivityIndicator style={s.grow} color={c.green} />
            )}
            {ready && user ? (
              <BottomNav
                select={(target) => {
                  setNotice('');
                  setStack(target.name === 'dashboard' ? [target] : [{ name: 'dashboard' }, target]);
                }}
              />
            ) : null}
          </Context.Provider>
        </SafeAreaView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
