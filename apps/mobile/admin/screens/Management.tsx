import { HelpPress as Pressable } from '../../src/components/Help';
import React, { useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  Bell,
  CalendarDays,
  Check,
  ChevronRight,
  CircleCheck,
  Database,
  FileText,
  Inbox,
  Mail,
  Route,
  Search,
  Trash2,
  Truck,
  UserRound,
  Users,
  type LucideIcon,
} from 'lucide-react-native';
import { Badge, Button, Field, Note, Page, c, confirmAction, s } from '../../src/components/ui';
import { useFeed, useNav, useTask } from '../../src/navigation';
import { words } from '../../src/domain/forms';
import {
  users,
  userDetails,
  removeWork,
  manageAccount,
  resetPreview,
  resetDemo,
  type WorkKind,
  type WorkEntry,
  type ManagedUser,
  type ManagedRole,
  type ResetMode,
} from '../api';

const styles = StyleSheet.create({
  panel: {
    borderColor: '#DEE4E7',
    backgroundColor: c.white,
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  row: {
    minHeight: 57,
    paddingVertical: 14,
    paddingHorizontal: 15,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EBF1F7',
  },
  rule: { borderBottomWidth: 1, borderBottomColor: '#E8ECEF', marginHorizontal: 15 },
  section: { fontSize: 17, lineHeight: 23, color: '#162F49' },
  meta: { fontSize: 13, lineHeight: 19, color: '#526777' },
  detail: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 15,
    paddingVertical: 12,
    alignItems: 'flex-start',
  },
  tabs: { flexDirection: 'row', borderBottomColor: '#D7DFE6', borderBottomWidth: 1 },
  tab: { alignItems: 'center', paddingVertical: 12, flex: 1, borderBottomWidth: 3 },
});
const labels: Record<WorkKind, [string, string, LucideIcon]> = {
  requests: ['Requests', 'request', FileText],
  trips: ['Trips', 'trip', Route],
  vehicles: ['Vehicles', 'vehicle', Truck],
  schedules: ['Schedules', 'shift', CalendarDays],
  offers: ['Invitations', 'invitation', Mail],
  proposals: ['Pickup offers', 'offer', Inbox],
  notifications: ['Alerts', 'alert', Bell],
};
function MenuRow({
  title,
  description,
  onPress,
  icon: Icon,
  children,
  selected,
  danger = false,
  disabled = false,
}: {
  title: string;
  description?: string;
  onPress: () => void;
  icon?: LucideIcon;
  children?: React.ReactNode;
  selected?: boolean;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable title={title} description={description}
      accessibilityRole="button"
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: pressed ? '#EFF4F7' : c.white, opacity: disabled ? 0.5 : 1 },
      ]}
    >
      {Icon ? <Icon size={21} color={danger ? c.red : c.blue} /> : null}
      <View style={[s.grow, { gap: 3 }]}>
        <Text style={[s.label, { color: danger ? c.red : '#18344F' }]}>{title}</Text>
        {description ? <Text style={[s.body, styles.meta]}>{description}</Text> : null}
      </View>
      {children}
      {selected !== undefined ? (
        selected ? (
          <Check size={20} color={c.blue} />
        ) : null
      ) : (
        <ChevronRight size={17} color="#86939E" />
      )}
    </Pressable>
  );
}
function Info({ items }: { items: { label: string; value: string }[] }) {
  return (
    <View style={styles.panel}>
      {items.map((d, i) => (
        <React.Fragment key={d.label}>
          {i ? <View style={styles.rule} /> : null}
          <View style={styles.detail}>
            <Text style={[s.body, styles.meta, { width: '36%' }]}>{d.label}</Text>
            <Text
              selectable
              style={[s.label, s.grow, { textAlign: 'right', fontSize: 14, color: '#18344F' }]}
            >
              {d.value}
            </Text>
          </View>
        </React.Fragment>
      ))}
    </View>
  );
}
function Identity({ account: u }: { account: ManagedUser }) {
  const initials = u.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((x) => x.charAt(0))
    .join('')
    .toUpperCase();
  return (
    <View style={s.row}>
      <View style={styles.avatar}>
        <Text style={[s.label, { color: c.blue }]}>{initials}</Text>
      </View>
      <View style={[s.grow, { gap: 2 }]}>
        <View style={s.row}>
          <Text style={[s.label, { flexShrink: 1, color: '#18344F', fontSize: 16 }]}>{u.name}</Text>
          {u.verified ? <CircleCheck accessibilityLabel="Verified" color={c.green} size={17} /> : null}
        </View>
        <Text style={[s.body, styles.meta]}>{u.email}</Text>
      </View>
    </View>
  );
}
const quantity = (count: number, unit: string) => count + ' ' + unit + (count === 1 ? '' : 's');
export function SettingsScreen() {
  const { go, user, token } = useNav();
  const feed = useFeed(() => resetPreview(token), false);
  return (
    <Page title="Settings">
      <View style={styles.panel}>
        <MenuRow
          icon={Users}
          title="Users"
          description="Farmers and drivers"
          onPress={() => go({ name: 'users', role: 'farmer' })}
        />
        <View style={styles.rule} />
        <MenuRow
          icon={UserRound}
          title="My account"
          description={user?.email}
          onPress={() => go({ name: 'profile' })}
        />
      </View>
      {feed.error ? (
        <>
          <Note error message={feed.error} />
          <Button label="Retry" onPress={() => void feed.refresh()} variant="secondary" />
        </>
      ) : null}
      {feed.data?.allowed ? (
        <View style={styles.panel}>
          <MenuRow
            icon={Database}
            title="Reset test data"
            description="Review what will be cleared"
            onPress={() => go({ name: 'resetDemo' })}
          />
        </View>
      ) : null}
    </Page>
  );
}

export function UsersScreen({ role }: { role: ManagedRole }) {
  const { go, token, replace } = useNav();
  const feed = useFeed(() => users(token));
  const [query, setQuery] = useState('');
  const all = feed.data?.users ?? [];
  const list = all
    .filter(
      (u) =>
        u.role === role &&
        [u.name, u.email, u.district, u.phone].some((v) =>
          v?.toLowerCase().includes(query.trim().toLowerCase()),
        ),
    )
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Page title="Users" feed={feed}>
      <View style={styles.tabs}>
        {(['farmer', 'driver'] as const).map((item) => {
          const selected = role === item;
          return (
            <Pressable
              key={item} title={words(item)} description={"Show "+item+" accounts and activity."}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              style={[styles.tab, { borderBottomColor: selected ? c.blue : 'transparent' }]}
              onPress={() => {
                setQuery('');
                replace({ name: 'users', role: item });
              }}
            >
              <Text style={[s.label, { color: selected ? c.blue : c.muted }]}>
                {words(item)}s ({all.filter((u) => u.role === item).length})
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View style={[styles.panel, s.row, { paddingHorizontal: 14 }]}>
        <Search color={c.muted} size={18} />
        <TextInput
          accessibilityLabel="Search users"
          style={[s.input, { minHeight: 46 }]}
          value={query}
          onChangeText={setQuery}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="Search by name or email"
          placeholderTextColor="#73808A"
        />
      </View>
      {!list.length ? (
        <Text style={s.body}>{query ? 'No matches.' : 'No ' + role + ' accounts yet.'}</Text>
      ) : (
        <View style={styles.panel}>
          {list.map((u, i) => (
            <React.Fragment key={u.id}>
              {i ? <View style={styles.rule} /> : null}
              <Pressable
                accessibilityRole="button"
                description="View this account’s verification status, records and activity." accessibilityLabel={'Open ' + u.name + ', ' + u.email}
                onPress={() => go({ name: 'member', id: u.id })}
                style={({ pressed }) => [styles.row, { backgroundColor: pressed ? '#EEF3F7' : c.white }]}
              >
                <View style={[s.grow, { gap: 5 }]}>
                  <Identity account={u} />
                  <Text style={[s.tiny, { marginLeft: 52, color: u.active ? c.green : c.muted }]}>
                    {quantity(u.records, role === 'farmer' ? 'request' : 'trip')}
                    {role === 'driver' ? ' · ' + quantity(u.vehicles, 'vehicle') : ''}
                    {u.active ? ' · On ride' : ''}
                  </Text>
                </View>
                <ChevronRight size={17} color="#86939E" />
              </Pressable>
            </React.Fragment>
          ))}
        </View>
      )}
    </Page>
  );
}

export function MemberScreen({ id }: { id: string }) {
  const { go, token, back } = useNav();
  const feed = useFeed(() => userDetails(token, id));
  const task = useTask(),
    data = feed.data,
    u = data?.account;
  const [message, setMessage] = useState('');
  const [deleting, setDeleting] = useState(false),
    [typed, setTyped] = useState('');
  const kinds: WorkKind[] =
    u?.role === 'driver'
      ? ['trips', 'vehicles', 'schedules', 'offers', 'proposals', 'notifications']
      : ['requests', 'offers', 'proposals', 'notifications'];
  function manage(action: 'clear' | 'remove') {
    if (!data || !u || u.active) return;
    const remove = action === 'remove';
    const warning =
      u.role === 'driver'
        ? 'Unstarted bookings return to farmers. Completed farmers keep their receipts. ' +
          (remove ? 'Vehicles are deleted.' : 'Vehicles are kept.')
        : 'Requests and offers will be removed. Other farmers keep their bookings.';
    confirmAction(
      (remove ? 'Delete account for ' : 'Clear activity for ') + u.name + '?',
      u.email + '\n\n' + warning + ' This signs them out and cannot be undone.',
      remove ? 'Delete account' : 'Clear activity',
      () =>
        task.run(
          () => manageAccount(token, id, data.version, action),
          (res) => {
            if (remove) {
              back();
              Alert.alert('Account deleted', u.name);
            } else {
              setMessage(res.message);
              void feed.refresh();
            }
          },
        ),
      true,
    );
  }
  return (
    <Page
      title={u?.role === 'driver' ? 'Driver details' : u ? 'Farmer details' : 'Account details'}
      feed={feed}
    >
      {data && u ? (
        <>
          <Identity account={u} />
          <Info
            items={[
              { label: 'Account', value: u.verified ? 'Verified' : 'Unverified' },
              { label: 'Documents', value: u.review ? words(u.review) : 'Not submitted' },
              ...(u.district ? [{ label: 'District', value: u.district }] : []),
              ...(u.phone ? [{ label: 'Phone', value: u.phone }] : []),
              ...(u.createdAt ? [{ label: 'Registered', value: u.createdAt }] : []),
            ]}
          />
          <Text style={[s.h, styles.section]}>Activity</Text>
          <View style={styles.panel}>
            {kinds.map((kind, i) => {
              const [title, , Icon] = labels[kind];
              return (
                <React.Fragment key={kind}>
                  {i ? <View style={styles.rule} /> : null}
                  <MenuRow title={title} icon={Icon} onPress={() => go({ name: 'activity', kind, id })}>
                    <Text style={[s.label, { color: c.blue }]}>{data.groups[kind].length}</Text>
                  </MenuRow>
                </React.Fragment>
              );
            })}
          </View>
          {u.active ? (
            <Note message="Finish the active ride before clearing this account or its activity." />
          ) : null}
          <View style={styles.panel}>
            <MenuRow
              title="Clear activity"
              disabled={task.busy || u.active}
              description={
                u.role === 'driver' ? 'Keep the account and registered vehicles' : 'Keep the farmer’s account'
              }
              onPress={() => manage('clear')}
            />
            <View style={styles.rule} />
            <MenuRow
              title="Delete account"
              danger
              icon={Trash2}
              disabled={task.busy || u.active}
              onPress={() => {
                setDeleting(!deleting);
                setTyped('');
                setMessage('');
              }}
            />
          </View>
          {deleting && !u.active ? (
            <>
              <Field
                label={'Type DELETE to remove ' + u.name}
                value={typed}
                onChangeText={setTyped}
                autoCapitalize="characters"
              />
              <Button
                label="Confirm account deletion"
                variant="danger"
                disabled={typed !== 'DELETE'}
                busy={task.busy}
                onPress={() => manage('remove')}
              />
              <Button
                label="Cancel"
                variant="secondary"
                onPress={() => {
                  setDeleting(false);
                  setTyped('');
                }}
              />
            </>
          ) : null}
          <Note error message={task.error} />
          <Note message={message} />
        </>
      ) : null}
    </Page>
  );
}
const summary = (entry: WorkEntry, kind: WorkKind) => {
  const field = (label: string) => entry.details.find((d) => d.label === label)?.value;
  if (kind === 'requests') {
    return [[field('Weight'), field('Pickup')].filter(Boolean).join(' · '), field('Ready at')]
      .filter(Boolean)
      .join('\n');
  }
  const show =
    kind === 'trips'
      ? ['Date', 'Vehicle', 'Weight']
      : kind === 'vehicles'
        ? ['Body', 'Payload']
        : kind === 'schedules'
          ? ['Vehicle', 'Hours']
          : kind === 'notifications'
            ? ['Received']
            : ['Created', 'Vehicle'];
  return show.map(field).filter(Boolean).join(' · ');
};
type GroupProps = { id: string; kind: WorkKind };
export function ActivityScreen({ id, kind }: GroupProps) {
  const { go, token } = useNav(),
    feed = useFeed(() => userDetails(token, id));
  const [query, setQuery] = useState('');
  const rows = (feed.data?.groups[kind] ?? []).filter((e) =>
    [e.title, e.status, ...e.details.map((v) => v.value)].some((v) =>
      v?.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  );
  return (
    <Page title={labels[kind][0]} subtitle={feed.data?.account.name} feed={feed}>
      {(feed.data?.groups[kind].length ?? 0) > 4 ? (
        <Field label="Search" value={query} onChangeText={setQuery} />
      ) : null}
      {rows.length ? (
        <View style={styles.panel}>
          {rows.map((entry, i) => (
            <React.Fragment key={entry.id}>
              {i ? <View style={styles.rule} /> : null}
              <MenuRow
                title={entry.title}
                description={summary(entry, kind)}
                onPress={() => go({ name: 'record', id, kind, recordId: entry.id })}
              >
                {entry.status ? <Badge status={entry.status} /> : null}
              </MenuRow>
            </React.Fragment>
          ))}
        </View>
      ) : (
        <Text style={s.body}>{query ? 'No matches.' : 'No ' + labels[kind][0].toLowerCase() + ' yet.'}</Text>
      )}
    </Page>
  );
}
export function RecordScreen({ id, kind, recordId }: GroupProps & { recordId: string }) {
  const { go, token, back } = useNav(),
    feed = useFeed(() => userDetails(token, id)),
    task = useTask();
  const entry = feed.data?.groups[kind].find((e) => e.id === recordId);
  const singular = labels[kind][1],
    data = feed.data;
  return (
    <Page title={words(singular) + ' details'} subtitle={data?.account.name} feed={feed}>
      {entry && data ? (
        <>
          <View style={s.between}>
            <Text style={[s.h, s.grow]}>{entry.title}</Text>
            {entry.status ? <Badge status={entry.status} /> : null}
          </View>
          <Info items={entry.details} />
          {kind === 'trips' && entry.status === 'in_transit' ? (
            <Button label="Track ride" onPress={() => go({ name: 'monitor', id: entry.id })} />
          ) : null}
          <Note error message={task.error} />
          {entry.canDelete ? (
            <Button
              label={'Delete ' + singular}
              variant="danger"
              icon={Trash2}
              busy={task.busy}
              onPress={() =>
                confirmAction(
                  'Delete this ' + singular + '?',
                  data.account.name +
                    ' · ' +
                    entry.title +
                    '\n\n' +
                    (entry.note ?? '') +
                    ' This cannot be undone.',
                  'Delete',
                  () => task.run(() => removeWork(token, id, data.version, kind, entry.id), back),
                  true,
                )
              }
            />
          ) : (
            <Note
              message={
                kind === 'schedules'
                  ? 'This shift has a booking. Remove the booking or finish its ride first.'
                  : 'Finish the ride before deleting this record.'
              }
            />
          )}
        </>
      ) : (
        <Text style={s.body}>This record has been removed.</Text>
      )}
    </Page>
  );
}

export function ResetDemoScreen() {
  const { token } = useNav();
  const feed = useFeed(() => resetPreview(token), false),
    task = useTask();
  const [mode, setMode] = useState<ResetMode>('activity'),
    [typed, setTyped] = useState(''),
    [message, setMessage] = useState('');
  const d = feed.data,
    counts = d?.counts;
  const phrase = counts?.active ? 'RESET RIDES' : 'RESET';
  const accounts = mode === 'accounts';
  const activityCount = counts
    ? counts.requests +
      counts.trips +
      counts.availability +
      counts.offers +
      counts.proposals +
      counts.notifications +
      counts.tripAssignments
    : 0;
  const total = counts
    ? activityCount + (accounts ? counts.farmers + counts.drivers + counts.vehicles : 0)
    : 0;
  function choose(next: ResetMode) {
    setMode(next);
    setTyped('');
    setMessage('');
    task.setError('');
  }
  return (
    <Page title="Reset test data" feed={feed}>
      {d?.allowed && counts ? (
        <>
          <View style={styles.panel}>
            <MenuRow
              title="Clear activity"
              description="Keep accounts and vehicles"
              selected={!accounts}
              onPress={() => choose('activity')}
            />
            <View style={styles.rule} />
            <MenuRow
              title="Keep admins only"
              description="Also remove all farmers, drivers and vehicles"
              selected={accounts}
              onPress={() => choose('accounts')}
            />
          </View>
          <Text style={[s.h, styles.section]}>Records to remove</Text>
          <Info
            items={[
              ...(accounts
                ? [
                    { label: 'Farmers', value: String(counts.farmers) },
                    { label: 'Drivers', value: String(counts.drivers) },
                    { label: 'Vehicles', value: String(counts.vehicles) },
                  ]
                : []),
              { label: 'Requests', value: String(counts.requests) },
              { label: 'Trips', value: String(counts.trips) },
              { label: 'Bookings', value: String(counts.tripAssignments) },
              { label: 'Schedules', value: String(counts.availability) },
              { label: 'Offers', value: String(counts.offers + counts.proposals) },
              { label: 'Alerts', value: String(counts.notifications) },
            ]}
          />
          {counts.active ? (
            <Text style={[s.label, { color: c.red }]}>
              This will also erase {quantity(counts.active, 'active test ride')}.
            </Text>
          ) : null}
          <Note message={message} />
          <Note error message={task.error} />
          {total ? (
            <>
              <Text style={s.body}>
                Applies to everyone on this demo server. Farmers and drivers will be signed out. The server
                keeps one backup, replaced at the next reset.
              </Text>
              <Field
                label={'Type ' + phrase + ' to continue'}
                value={typed}
                autoCapitalize="characters"
                onChangeText={setTyped}
              />
              <Button
                label={accounts ? 'Remove all except admins' : 'Clear all activity'}
                variant="danger"
                icon={Trash2}
                busy={task.busy}
                disabled={typed !== phrase}
                onPress={() =>
                  confirmAction(
                    'Reset this demo server?',
                    (accounts
                      ? 'Delete all non-admin accounts and vehicles. '
                      : 'Keep all accounts and vehicles. ') +
                      'Clear every request, booking, trip, shift, offer and alert. This cannot be undone in the app.',
                    'Reset',
                    () =>
                      task.run(
                        () => resetDemo(token, mode, typed, d.version),
                        (res) => {
                          choose('activity');
                          setMessage(res.message);
                          void feed.refresh();
                        },
                      ),
                    true,
                  )
                }
              />
            </>
          ) : (
            <Text style={s.body}>Nothing to clear for this option.</Text>
          )}
        </>
      ) : (
        <Note message="Reset is available only in demo mode." />
      )}
    </Page>
  );
}
