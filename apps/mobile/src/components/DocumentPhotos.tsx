import React, { useState } from 'react';
import { Image, Text, View } from 'react-native';
import { ImagePlus, Check } from 'lucide-react-native';
import { launchImageLibraryAsync } from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Button, Choices, Link, Note, s, c } from './ui';
import { apiBase } from '../auth/client';

export type DocumentProps = {
  fields: { key: string; label: string }[];
  busy: boolean;
  submit: (photos?: Record<string, string>) => void;
};
export function DocumentPhotos({ fields, busy, submit }: DocumentProps) {
  const [method, setMethod] = useState<'photos' | 'in_person'>('in_person');
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(''),
    [error, setError] = useState('');
  const ready = fields.length > 0 && fields.every((f) => !!photos[f.key]);
  const local = apiBase().startsWith('http:');
  async function choose(key: string) {
    if (busy || loading) return;
    setLoading(key);
    setError('');
    try {
      const pick = await launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: false,
        exif: false,
      });
      if (pick.canceled) return;
      const image = pick.assets[0];
      const ctx = ImageManipulator.manipulate(image.uri);
      if (Math.max(image.width, image.height) > 1200)
        ctx.resize(image.width > image.height ? { width: 1200 } : { height: 1200 });
      const rendered = await ctx.renderAsync();
      const { base64 } = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.66, base64: true });
      if (!base64 || base64.length > 420000) throw new Error('Crop the photo to the page and try again.');
      setPhotos((prev) => ({ ...prev, [key]: base64 }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read the photo.');
    } finally {
      setLoading('');
    }
  }
  return (
    <View style={s.group}>
      {local ? (
        <Text style={s.tiny}>In-person review · Photo uploads require HTTPS.</Text>
      ) : (
        <Choices
          label="Documents"
          choices={['photos', 'in_person'] as const}
          value={method}
          onChange={(m) => {
            setMethod(m);
            setPhotos({});
            setError('');
          }}
        />
      )}
      {method === 'photos' ? (
        <>
          <Text style={s.tiny}>
            Only the admin can open submitted photos. The API removes them after review.
          </Text>
          {fields.map((f) => (
            <View key={f.key} style={s.group}>
              {photos[f.key] ? (
                <View style={s.row}>
                  <Image
                    accessibilityLabel={f.label}
                    style={{ width: 56, height: 62, borderRadius: 5 }}
                    source={{ uri: 'data:image/jpeg;base64,' + photos[f.key] }}
                  />
                  <View style={s.grow}>
                    <Text style={s.label}>{f.label}</Text>
                    <Link label="Replace photo" onPress={() => void choose(f.key)} />
                  </View>
                  <Check color={c.green} size={20} />
                </View>
              ) : (
                <Button
                  icon={ImagePlus}
                  variant="secondary"
                  label={f.label}
                  busy={loading === f.key}
                  disabled={!!loading || busy}
                  onPress={() => void choose(f.key)}
                />
              )}
            </View>
          ))}
          <Note error message={error} />
        </>
      ) : (
        <Text style={s.body}>Bring the originals to the admin for review.</Text>
      )}
      <Button
        label={method === 'photos' ? 'Submit documents' : 'Request in-person review'}
        busy={busy}
        disabled={!!loading || (method === 'photos' && !ready)}
        onPress={() =>
          submit(
            method === 'photos' ? Object.fromEntries(fields.map((f) => [f.key, photos[f.key]])) : undefined,
          )
        }
      />
    </View>
  );
}
