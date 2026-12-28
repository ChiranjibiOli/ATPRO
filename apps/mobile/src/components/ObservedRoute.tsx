import React from 'react';
import { Text } from 'react-native';
import { apiRequest } from '../auth/client';
import { useNav, useFeed } from '../navigation';
import { RouteMap } from './RouteMap';
import { s } from './ui';

// Road data can fail without interrupting the live location and status feed.
export function ObservedRoute({
  roadId,
  ...props
}: Omit<React.ComponentProps<typeof RouteMap>, 'line'> & { roadId: string }) {
  const { token } = useNav();
  const feed = useFeed(
    () =>
      props.location
        ? apiRequest<{ line: [number, number][]; waiting?: boolean }>(
            '/api/auth/roads/' + encodeURIComponent(roadId),
            'GET',
            undefined,
            token,
          )
        : Promise.resolve({ line: [] as [number, number][], waiting: false }),
    30000,
  );
  return (
    <>
      <RouteMap {...props} line={props.location && !feed.error ? feed.data?.line : undefined} />
      {props.location && feed.data?.waiting ? (
        <Text style={s.tiny}>
          Another pickup comes first. Roads appear when your pickup or the market is next.
        </Text>
      ) : null}
      {props.location && feed.error ? (
        <Text style={s.tiny}>Roads unavailable. Showing stop pins.</Text>
      ) : null}
    </>
  );
}
