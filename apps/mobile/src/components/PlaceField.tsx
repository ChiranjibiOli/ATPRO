import React, { useState } from 'react';
import { ActivityIndicator, Alert, Linking, Text, View, Platform } from 'react-native';
import * as Location from 'expo-location';
import { MapPin } from 'lucide-react-native';
import type { Coordinates } from '../auth/client';
import { editPlace, mapUrl, type Place } from '../domain/forms';
import { c, Field, Link, Note, s } from './ui';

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
}: {
  label: string;
  value: Place;
  onChange: (p: Place) => void;
  error?: string;
  placeholder: string;
  market?: boolean;
}) {
  const [busy, setBusy] = useState(false),
    [problem, setProblem] = useState('');
  async function locate(gps: boolean) {
    if (busy) return;
    setProblem('');
    setBusy(true);
    try {
      if (gps || Platform.OS === 'android') {
        const result = await Location.requestForegroundPermissionsAsync();
        if (!result.granted)
          throw new Error('Location permission was declined. You can still enter a place name.');
      }
      let name = value.name.trim();
      let coords: Coordinates;
      if (gps) {
        coords = (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High })).coords;
        const [address] = await Location.reverseGeocodeAsync(coords).catch(() => []);
        const local = [address?.district, address?.city, address?.subregion].filter(Boolean);
        const area = [...new Set(local)].join(', ');
        name = area || name;
        if (name.length < 5)
          throw new Error('Enter a nearby town or public landmark, then tap Use my location again.');
      } else {
        if (name.length < 3) throw new Error('Enter a place name first.');
        const matches = await Location.geocodeAsync(/nepal/i.test(name) ? name : name + ', Nepal');
        if (!matches.length)
          throw new Error('No map result. Include the municipality and district, then try again.');
        if (matches.length > 1)
          throw new Error('More than one match. Add the district or a nearby landmark.');
        coords = matches[0];
      }
      const point = { latitude: coords.latitude, longitude: coords.longitude };
      onChange({ name, point });
    } catch (e) {
      setProblem(
        e instanceof Error && !(e as { code?: unknown }).code
          ? e.message
          : 'Location lookup failed. Check your connection or use a place name only.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={s.group}>
      <Field
        label={label}
        value={value.name}
        editable={!busy}
        onChangeText={(name) => {
          setProblem('');
          onChange(editPlace(value, name));
        }}
        error={error}
        placeholder={placeholder}
        autoCapitalize="words"
        maxLength={market ? 120 : 200}
      />
      {busy ? (
        <ActivityIndicator color={c.green} />
      ) : (
        <View style={s.wrap}>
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
        </View>
      )}
      {value.point ? (
        <Text style={s.tiny}>Check this pin before saving. Map data © OpenStreetMap contributors.</Text>
      ) : null}
      <Note message={problem} error />
    </View>
  );
}
