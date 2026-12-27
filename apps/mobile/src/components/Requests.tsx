import React, { useState } from 'react';
import { Text } from 'react-native';
import type { Board, Listing } from '../auth/client';
import { findListings } from '../domain/forms';
import { Field, LoadCard, s } from './ui';
export function Requests({
  board,
  renderDetails,
  empty,
}: {
  board?: Board;
  renderDetails?: (item: Listing) => React.ReactNode;
  empty?: string;
}) {
  const [search, setSearch] = useState('');
  const items = findListings(board?.requests ?? [], search);
  return (
    <>
      <Field
        label="Search requests"
        placeholder="Crop, name, plate, place or status"
        value={search}
        onChangeText={setSearch}
      />
      {!items.length ? (
        <Text style={s.body}>
          {search ? 'No matching requests.' : (empty ?? 'No requests yet. Pull down to refresh.')}
        </Text>
      ) : null}
      {items.map((item) => (
        <LoadCard key={item.id} item={item}>
          {renderDetails?.(item)}
        </LoadCard>
      ))}
    </>
  );
}
