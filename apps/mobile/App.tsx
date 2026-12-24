import React, { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, StatusBar, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import { Manrope_500Medium, Manrope_700Bold, Manrope_800ExtraBold } from '@expo-google-fonts/manrope';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createRolePreferenceStore } from './src/domain/preference';
import { ApiError, me, logout, type AuthUser, type LoginResult, type UserRole } from './src/auth/client';
import { sessionStore } from './src/auth/session';
import { Context, type Screen } from './src/navigation';
import { c, s } from './src/components/ui';
import { HomeScreen } from './src/screens/HomeScreen';
import { RolesScreen } from './src/screens/RolesScreen';
import { LoginScreen, RegisterScreen } from './src/screens/AuthScreen';
import { AccountScreen } from './src/screens/AccountScreen';
import { FarmerDashboardScreen } from './src/screens/FarmerDashboardScreen';
import { CreateRequestScreen } from './src/screens/CreateRequestScreen';
import { RequestDetailScreen } from './src/screens/RequestDetailScreen';
import { DriverDashboardScreen, AdminDashboardScreen } from './src/screens/DriverDashboardScreen';
import { DriverAvailabilityScreen } from './src/screens/DriverAvailabilityScreen';
import { RegisterVehicleScreen } from './src/screens/RegisterVehicleScreen';
import { DriverOffersScreen, PlanScreen } from './src/screens/DriverOffersScreen';
import { TripsScreen } from './src/screens/TripsScreen';

const preferenceStore = createRolePreferenceStore(AsyncStorage);
function render(page: Screen, user: AuthUser | null) {
  if (!user) {
    switch (page.name) {
      case 'roles':
      case 'signup':
        return <RolesScreen signup={page.name === 'signup'} />;
      case 'login':
        return <LoginScreen role={page.role} email={page.email} />;
      case 'register':
        return <RegisterScreen role={page.role} />;
      default:
        return <HomeScreen />;
    }
  }
  if (page.name === 'profile') return <AccountScreen />;
  if (user.role === 'admin') return <AdminDashboardScreen />;
  if (user.role === 'farmer') {
    if (page.name === 'form') return <CreateRequestScreen existing={page.existing} />;
    if (page.name === 'detail') return <RequestDetailScreen id={page.id} />;
    return <FarmerDashboardScreen />;
  }
  switch (page.name) {
    case 'vehicle':
      return <RegisterVehicleScreen />;
    case 'shift':
      return <DriverAvailabilityScreen />;
    case 'offers':
      return <DriverOffersScreen />;
    case 'plan':
      return <PlanScreen plan={page.plan} />;
    case 'trips':
      return <TripsScreen />;
    default:
      return <DriverDashboardScreen />;
  }
}

export default function App() {
  const [fonts, fontError] = useFonts({ Manrope_500Medium, Manrope_700Bold, Manrope_800ExtraBold });
  const [stack, setStack] = useState<Screen[]>([{ name: 'home' }]);
  const [session, setSession] = useState<{ user: AuthUser; token: string } | null>(null);
  const [ready, setReady] = useState(false),
    [notice, setNotice] = useState('');
  const [preference, setPreference] = useState<UserRole | null>(null);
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
  const home = () => {
    setNotice('');
    setStack([{ name: user ? 'dashboard' : 'home' }]);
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
    preferenceStore
      .load()
      .then((r) => {
        if (active) setPreference(r);
      })
      .catch(() => {});
    (async () => {
      try {
        const saved = await sessionStore.get();
        if (saved) {
          const { user } = await me(saved);
          if (active) {
            setSession({ user, token: saved });
            setStack([{ name: 'dashboard' }]);
          }
        }
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) await sessionStore.clear().catch(() => {});
        else if (active) setNotice('Could not restore your session. Check your connection and sign in.');
      } finally {
        if (active) setReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);
  const remember = (role: UserRole | null) => {
    setPreference(role);
    (role ? preferenceStore.save(role) : preferenceStore.clear()).catch(() =>
      setNotice('Could not save this preference.'),
    );
  };
  async function login(result: LoginResult) {
    try {
      await sessionStore.save(result.token);
    } catch {
      await logout(result.token).catch(() => {});
      throw new Error('Could not save a secure session on this device.');
    }
    setNotice('');
    setSession(result);
    setStack([{ name: 'dashboard' }]);
  }
  function expired() {
    void sessionStore.clear().catch(() => {});
    setSession(null);
    setNotice('Your session expired. Please sign in again.');
    setStack([{ name: 'home' }, { name: 'login', role: user?.role }]);
  }
  async function signOut() {
    let warning = '';
    try {
      await logout(token);
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401))
        warning = 'Signed out on this phone. The server could not confirm revocation.';
    }
    await sessionStore.clear();
    setSession(null);
    setNotice(warning);
    setStack([{ name: 'home' }]);
  }
  const welcome = page.name === 'home' && !user;
  return (
    <SafeAreaProvider>
      <SafeAreaView
        style={[s.grow, { backgroundColor: welcome ? '#DDEEE2' : c.paper }]}
        edges={['top', 'left', 'right']}
      >
        <StatusBar barStyle="dark-content" />
        <SafeAreaView edges={['bottom']} style={[s.grow, { backgroundColor: c.paper }]}>
          <Context.Provider
            value={{
              page,
              user,
              token,
              go,
              replace,
              back,
              home,
              preference,
              remember,
              login,
              expired,
              signOut,
              notice,
            }}
          >
            {ready && (fonts || fontError) ? (
              <View style={s.grow} key={page.name + stack.length}>
                {render(page, user)}
              </View>
            ) : (
              <ActivityIndicator style={s.grow} color={c.green} />
            )}
          </Context.Provider>
        </SafeAreaView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
