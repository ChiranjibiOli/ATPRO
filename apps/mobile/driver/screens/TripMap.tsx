import React, { useEffect, useState } from 'react';
import { AppState, Text, View } from 'react-native';
import * as Location from 'expo-location';
import { Navigation } from 'lucide-react-native';
import { RouteMap } from '../../src/components/RouteMap';
import { Button, Note, s, c, Link, confirmAction } from '../../src/components/ui';
import { useNav } from '../../src/navigation';

import type { Coordinates, Position, Trip } from '../../src/auth/client';
import { routeShape, sharePosition } from '../api';

export function TripMap({
  trip,
  autoShare = false,
  practiceLine,
  practiceDone = 0,
  onGate,
}: {
  trip: Trip;
  autoShare?: boolean;
  practiceLine?: [number, number][];
  practiceDone?: number;
  onGate?: (gate: Trip['gate']) => void;
}) {
  const { token } = useNav();
  const id = trip.id;
  const today = trip.canDrive !== false && trip.status === 'in_transit' && !practiceLine;
  const [sharing, setSharing] = useState(autoShare);
  const [gps, setGps] = useState<Position | null>(null);
  const [error, setError] = useState('');
  const [attempt, retry] = useState(0);
  const [focus, setFocus] = useState(-1);
  const [path, setPath] = useState<Awaited<ReturnType<typeof routeShape>>>();
  const [failed, setFailed] = useState(false);
  const done = trip.stops.filter((s) => s.status === 'picked_up').length;
  // Refresh road geometry less often than the moving marker, and immediately on stop changes.
  const hasFix = sharing && !!gps;
  useEffect(() => {
    if (!today || !hasFix) return;
    const timer = setInterval(() => retry((n) => n + 1), 30000);
    return () => clearInterval(timer);
  }, [today, hasFix]);
  useEffect(() => {
    setFocus(-1);
    setPath(undefined);
  }, [id, trip.revision, done, hasFix]);
  useEffect(() => {
    setFailed(false);
    if (practiceLine) return;
    let alive = true;
    routeShape(token, id)
      .then((r) => {
        if (!alive) return;
        if (r.revision === trip.revision && (r.offset ?? 0) === done) setPath(r);
        else setFailed(true);
      })
      .catch(() => {
        if (alive) {
          setFailed(true);
          setPath(undefined);
        }
      });
    return () => {
      alive = false;
    };
  }, [token, id, trip.revision, done, attempt, hasFix, practiceLine]);
  useEffect(() => {
    if (!sharing || !today) return;
    let alive = true,
      busy = false,
      last = 0,
      watch: Location.LocationSubscription | undefined;
    let inflight = Promise.resolve();
    let app: ReturnType<typeof AppState.addEventListener> | undefined;
    async function start() {
      const result = await Location.requestForegroundPermissionsAsync();
      if (!alive) return;
      if (!result.granted) throw new Error('Allow location in phone settings.');
      app = AppState.addEventListener('change', (state) => {
        if (state !== 'active') {
          setSharing(false);
          setGps(null);
        }
      });
      if (AppState.currentState !== 'active') {
        setSharing(false);
        return;
      }
      const sub = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.High, timeInterval: 6000, distanceInterval: 0 },
        (fix) => {
          if (!alive || busy || Date.now() - last < 5500 || Date.now() - fix.timestamp > 60000) return;
          const { latitude, longitude } = fix.coords;
          busy = true;
          last = Date.now();
          inflight = sharePosition(token, id, {
            point: { latitude, longitude },
            accuracy: fix.coords.accuracy,
            timestamp: Math.floor(fix.timestamp),
            mocked: fix.mocked,
          })
            .then((r) => {
              if (alive) {
                setGps(r.location);
                onGate?.(r.gate);
                setError('');
              }
            })
            .catch((err) => {
              if (alive) {
                onGate?.(undefined);
                setError(err.message || 'Location update failed. Retrying…');
                setGps(null);
              }
            })
            .finally(() => {
              busy = false;
            });
        },
      );
      if (alive) watch = sub;
      else sub.remove();
    }
    start().catch((e) => {
      if (alive) {
        setSharing(false);
        setError(e.message);
      }
    });
    return () => {
      alive = false;
      onGate?.(undefined);
      app?.remove();
      watch?.remove();
      void inflight.then(() => sharePosition(token, id, null)).catch(() => {});
    };
  }, [sharing, token, id, today, onGate]);
  const stops = trip.stops.slice(done);
  const points = stops.map((s) => s.point).filter((p): p is Coordinates => !!p);
  const currentPath = path?.revision === trip.revision && (path.offset ?? 0) === done ? path : undefined;
  const origin = currentPath?.origin ?? trip.stops[done - 1]?.point ?? trip.startPoint;
  const line = practiceLine ?? currentPath?.line ?? [];
  if (!origin || !trip.marketPoint || points.length !== stops.length)
    return <Note message="A stop pin is missing. Refresh the trip." error />;
  const names = [
    trip.status === 'in_transit' ? 'Route start' : (trip.startName ?? 'Start'),
    ...stops.map((s) => s.pickupName ?? 'Pickup'),
    trip.marketName,
  ];
  return (
    <View style={[s.card, { padding: 12 }]}>
      <View style={s.between}>
        <Text style={s.h}>Route map</Text>
        {practiceLine ? null : (
          <Link label={failed ? 'Retry roads' : 'Refresh route'} onPress={() => retry((n) => n + 1)} />
        )}
      </View>
      <RouteMap
        start
        points={[origin, ...points, trip.marketPoint]}
        done={done + practiceDone}
        offset={done}
        line={line}
        names={names}
        focus={focus}
        onFocus={setFocus}
        location={sharing ? gps : today ? null : (trip.location ?? null)}
      />
      {!line.length ? (
        <Text style={[s.tiny, { color: failed || practiceLine ? c.rust : c.muted }]}>
          {failed || practiceLine ? 'Road unavailable. The pins show the saved places.' : 'Loading roads…'}
        </Text>
      ) : null}
      {today ? (
        <Button
          icon={Navigation}
          variant={sharing ? 'danger' : 'secondary'}
          label={sharing ? 'Stop sharing' : 'Share live location'}
          onPress={() => {
            if (sharing) {
              setSharing(false);
              setGps(null);
            } else
              confirmAction(
                'Share with farmers and admin?',
                'Your position is shared while this trip is open. It clears on exit or after 90 seconds without updates. Confirming a stop needs a fix from the last 30 seconds.',
                'Share',
                () => {
                  setError('');
                  setSharing(true);
                },
              );
          }}
        />
      ) : null}
      <Note error message={error} />
    </View>
  );
}
