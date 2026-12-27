import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import {
  ApiError,
  type AuthUser,
  type UserRole,
  type LoginResult,
  type TransportRequest,
  type Plan,
} from './auth/client';

export type Screen =
  | {
      name:
        | 'home'
        | 'register'
        | 'dashboard'
        | 'addVehicle'
        | 'vehicle'
        | 'offers'
        | 'trips'
        | 'profile'
        | 'messages'
        | 'events'
        | 'settings'
        | 'resetDemo'
        | 'reviews'
        | 'rides';
    }
  | { name: 'users'; role: 'farmer' | 'driver' }
  | { name: 'member'; id: string }
  | { name: 'activity'; id: string; kind: import('../admin/api').WorkKind }
  | { name: 'record'; id: string; kind: import('../admin/api').WorkKind; recordId: string }
  | { name: 'shift'; vehicleId?: string; date?: string }
  | { name: 'login'; email?: string }
  | { name: 'form'; existing?: TransportRequest }
  | {name:'chat';id:string;vehicleId:string}
  | {name:'choose';tripId?:string}
  | { name: 'pickup' | 'ride' | 'monitor' | 'invitation' | 'pool'; id: string }
  | { name: 'detail'; id: string; source?: 'events' }
  | { name: 'plan'; plan: Plan };
export type Navigation = {
  page: Screen;
  go: (page: Screen) => void;
  replace: (page: Screen) => void;
  back: () => void;
  app: UserRole;
  user: AuthUser | null;
  token: string;
  login: (data: LoginResult, onboarding?: boolean) => Promise<void>;
  signOut: () => Promise<void>;
  expired: () => void;
  notice: string;
};
export const Context = createContext<Navigation>(null!);
export const useNav = () => useContext(Context);
export function useTask() {
  const { expired, token } = useNav();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [fields, setFields] = useState<Record<string, string>>({});
  const running = useRef(false),
    mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  async function run<T>(op: () => Promise<T>, done?: (value: T) => void) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    setFields({});
    try {
      const value = await op();
      if (mounted.current) done?.(value);
    } catch (e) {
      if (!mounted.current) return;
      if (token && e instanceof ApiError && e.status === 401) {
        expired();
        return;
      }
      setFields(e instanceof ApiError ? (e.fields ?? {}) : {});
      setError(e instanceof Error ? e.message : 'Something went wrong. Try again.');
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  return { run, busy, error, fields, setFields, setError };
}
// Each page mounts for one route and session. Serialize refreshes and pause in background.
export function useFeed<T>(load: () => Promise<T>, poll: boolean | number = true) {
  const [data, setData] = useState<T>();
  const task = useTask();
  const latest = useRef(load);
  latest.current = load;
  const waiting = useRef(false);
  const inFlight = useRef(false);
  // A post/accept can finish during a poll. Queue one fresh read after that
  // response instead of leaving the previous action enabled until the next tick.
  const refresh = async () => {
    if (inFlight.current) {
      waiting.current = true;
      return;
    }
    inFlight.current = true;
    do {
      waiting.current = false;
      await task.run(
        () => latest.current(),
        (value) => {
          if (!waiting.current) setData(value);
        },
      );
    } while (waiting.current);
    inFlight.current = false;
  };
  useEffect(() => {
    void refresh();
    if (!poll) return;
    const timer = setInterval(
      () => {
        if (AppState.currentState === 'active' && !inFlight.current) void refresh();
      },
      typeof poll === 'number' ? poll : 15000,
    );
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, []);
  return { data, refresh, busy: task.busy, error: task.error };
}
