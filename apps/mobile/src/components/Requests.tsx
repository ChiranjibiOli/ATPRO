import React, { useState } from 'react';
import { Text } from 'react-native';
import type { Board } from '../auth/client';
import { findListings } from '../domain/forms';
import { Field, LoadCard, s } from './ui';
export function Requests({ board }: { board?: Board }) {
  const [search, setSearch] = useState('');
  const items = findListings(board?.requests ?? [], search);
  return (
    <>
      <Field
        label="Search requests"
        placeholder="Crop, place or status"
        value={search}
        onChangeText={setSearch}
      />
      {!items.length ? (
        <Text style={s.body}>
          {search ? 'No matching requests.' : 'No requests yet. Pull down to refresh.'}
        </Text>
      ) : null}
      {items.map((item) => (
        <LoadCard key={item.id} item={item} />
      ))}
    </>
  );
}
