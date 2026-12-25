import React, { useEffect, useState } from 'react';
import { AppState, Text, View } from 'react-native';
import * as Location from 'expo-location';
import { Navigation } from 'lucide-react-native';
import { RouteMap } from '../../src/components/RouteMap';
import { Button, Note, s, confirmAction } from '../../src/components/ui';
import { useNav } from '../../src/navigation';
import { dateAhead } from '../../src/domain/forms';
import type { Coordinates, Position, Trip } from '../../src/auth/client';
import { routeShape, sharePosition } from '../api';

export function TripMap({ trip, autoShare = false }: { trip: Trip; autoShare?: boolean }) {
  const { token } = useNav();
  const [line, setLine] = useState<[number, number][]>([]),
    [missing, setMissing] = useState(false);
  const [sharing, setSharing] = useState(autoShare),
    [gps, setGps] = useState<Position | null>(null),
    [error, setError] = useState('');
  const today = trip.status === 'in_transit' && trip.pickupDate === dateAhead(0);
  const id = trip.id;
  useEffect(() => {
    let active = true;
    setLine([]);
    setMissing(false);
    routeShape(token, id)
      .then((r) => {
        if (active && r.revision === trip.revision) setLine(r.line);
      })
      .catch(() => {
        if (active) setMissing(true);
      });
    return () => {
      active = false;
    };
  }, [token, id, trip.revision]);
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
          inflight = sharePosition(token, id, { latitude, longitude })
            .then((r) => {
              if (alive) {
                setGps(r.location);
                setError('');
              }
            })
            .catch(() => {
              if (alive) {
                setError('Location update failed. Retrying…');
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
      app?.remove();
      watch?.remove();
      void inflight.then(() => sharePosition(token, id, null)).catch(() => {});
    };
  }, [sharing, token, id, today]);
  const stops = trip.stops.map((s) => s.point).filter((p): p is Coordinates => !!p);
  if (!trip.marketPoint || stops.length !== trip.stops.length) return null;
  return (
    <View style={s.group}>
      <RouteMap
        start={!!trip.startPoint}
        points={[...(trip.startPoint ? [trip.startPoint] : []), ...stops, trip.marketPoint]}
        done={trip.stops.filter((s) => s.status === 'picked_up').length}
        line={line}
        location={sharing && gps && Date.now() - Date.parse(gps.updatedAt) < 90000 ? gps : null}
      />
      <Text style={s.tiny}>
        {missing
          ? 'Road line unavailable · Stop pins shown'
          : line.length
            ? 'Roads · OSRM'
            : 'Loading route…'}
      </Text>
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
                'Your position is shared while Ride now is open. It clears on exit or after 90 seconds without updates.',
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
