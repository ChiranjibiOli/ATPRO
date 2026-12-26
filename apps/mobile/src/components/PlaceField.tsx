import React, { useState } from 'react';
import { ActivityIndicator, Alert, Linking, Text, View, Platform } from 'react-native';
import * as Location from 'expo-location';
import { MapPin } from 'lucide-react-native';
import type { Coordinates } from '../auth/client';
import { editPlace, mapUrl, type Place } from '../domain/forms';
import { RouteMap } from './RouteMap';
import { c, Button, Field, Link, Note, s } from './ui';

export function MapLink({ point, label = 'View pin on map' }: { point: Coordinates; label?: string }) {
  return (
    <Link
      label={label}
      onPress={() => void Linking.openURL(mapUrl(point)).catch(() => Alert.alert('Unable to open the map.'))}
    />
  );
}
export function PlaceField({
  label,
  value,
  onChange,
  error,
  placeholder,
  market = false,
  fixed = false,
  near,
}: {
  label: string;
  value: Place;
  onChange: (p: Place) => void;
  error?: string;
  placeholder: string;
  market?: boolean;
  fixed?: boolean;
  near?: Coordinates;
}) {
  const [busy, setBusy] = useState(false),
    [problem, setProblem] = useState('');
  const [picking, showMap] = useState(false);
  const [selected, select] = useState<Coordinates>();
  const [center, setCenter] = useState<Coordinates>();
  function chooseOnMap(start?: Coordinates) {
    setCenter(start ?? value.point ?? near);
    select(undefined);
    showMap(true);
    setProblem('');
  }
  async function locate(gps: boolean) {
    if (busy) return;
    setProblem('');
    setBusy(true);
    try {
      if (gps || Platform.OS === 'android') {
        const result = await Location.requestForegroundPermissionsAsync();
        if (!result.granted) throw new Error('Allow location access in Settings to find a map pin.');
      }
      let name = value.name.trim();
      let coords: Coordinates;
      if (gps) {
        coords = (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High })).coords;
        const [address] = await Location.reverseGeocodeAsync(coords).catch(() => []);
        const local = [address?.district, address?.city, address?.subregion].filter(Boolean);
        const area = [...new Set(local)].join(', ');
        name = fixed ? name : area || name;
        if (name.length < 5)
          throw new Error('Enter a nearby town or public landmark, then tap Use my location again.');
      } else {
        if (name.length < 3) throw new Error('Enter a place name first.');
        const matches = await Location.geocodeAsync(/nepal/i.test(name) ? name : name + ', Nepal');
        if (!matches.length)
          throw new Error('No map result. Include the municipality and district, then try again.');
        if (matches.length > 1) {
          chooseOnMap({ latitude: matches[0].latitude, longitude: matches[0].longitude });
          setProblem('Several matches found. Move the map and tap the right place.');
          return;
        }
        coords = matches[0];
      }
      const point = { latitude: coords.latitude, longitude: coords.longitude };
      onChange({ name, point });
    } catch (e) {
      setProblem(
        e instanceof Error && !(e as { code?: unknown }).code
          ? e.message
          : 'Location lookup failed. Check your connection and try again.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={s.group}>
      {fixed ? (
        <View style={{ gap: 4 }}>
          <Text style={s.tiny}>{label}</Text>
          <Text style={s.label}>{value.name}</Text>
        </View>
      ) : (
        <Field
          label={label}
          value={value.name}
          editable={!busy && !picking}
          onChangeText={(name) => {
            setProblem('');
            onChange(editPlace(value, name));
          }}
          error={error}
          placeholder={placeholder}
          autoCapitalize="words"
          maxLength={market ? 120 : 200}
        />
      )}
      {busy ? (
        <ActivityIndicator color={c.green} />
      ) : picking ? (
        <>
          <RouteMap points={[]} done={0} picker={{ market, center, onPick: select }} />
          <Button
            label="Use selected pin"
            disabled={!selected}
            onPress={() => {
              if (selected) onChange({ name: value.name, point: selected });
              showMap(false);
              setProblem('');
            }}
          />
          <Link
            label="Cancel map"
            onPress={() => {
              showMap(false);
              setProblem('');
            }}
          />
        </>
      ) : (
        <View style={[s.wrap, { columnGap: 16, rowGap: 0 }]}>
          {value.point ? (
            <>
              <MapPin size={18} color={c.green} />
              <MapLink point={value.point} label="Check map pin" />
              <Link label="Remove pin" onPress={() => onChange({ name: value.name })} />
            </>
          ) : (
            <>
              <Link label="Find on map" onPress={() => locate(false)} />
              {!market ? <Link label="Use my location" onPress={() => locate(true)} /> : null}
            </>
          )}
          <Link label={value.point ? 'Adjust pin' : 'Pick on map'} onPress={() => chooseOnMap()} />
        </View>
      )}
      {value.point && !picking ? (
        <Text style={s.tiny}>Check this pin before saving. Map data © OpenStreetMap contributors.</Text>
      ) : null}
      <Note message={problem} error />
    </View>
  );
}
