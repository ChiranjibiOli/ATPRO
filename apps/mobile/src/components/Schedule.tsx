import { HelpPress as Pressable } from './Help';
import React, { useState } from 'react';
import { Modal, Text, View, ScrollView, StyleSheet } from 'react-native';
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, Minus, Plus, X } from 'lucide-react-native';
import { dateAhead } from '../domain/forms';
import { displayDate, monthGrid, pad, parts, type Era } from '../domain/calendar';
import { Button, c, s, Round } from './ui';

type Props = {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  optional?: boolean;
  highlighted?: string[];
};
const styles = StyleSheet.create({
  cover: { flex: 1, backgroundColor: 'rgba(4,29,25,.52)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: c.white,
    padding: 20,
    paddingBottom: 36,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '92%',
  },
  field: {
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 16,
    minHeight: 57,
    padding: 13,
    backgroundColor: c.white,
  },
  cell: { height: 44, alignItems: 'center', justifyContent: 'center' },
  dot: { height: 39, width: 39, alignItems: 'center', justifyContent: 'center', borderRadius: 20 },
  tab: { borderRadius: 12, paddingVertical: 9, alignItems: 'center', flex: 1 },
  clear: { color: c.rust, textAlign: 'center', padding: 12 },
});
function Sheet({ title, close, children }: { title: string; close: () => void; children: React.ReactNode }) {
  return (
    <Modal transparent animationType="slide" onRequestClose={close}>
      <View style={styles.cover}>
        <Pressable accessibilityLabel="Close" style={StyleSheet.absoluteFill} onPress={close} />
        <View style={styles.sheet}>
          <View style={[s.between, { marginBottom: 14 }]}>
            <Text style={s.h}>{title}</Text>
            <Round label="Close picker" icon={X} onPress={close} />
          </View>
          <ScrollView contentContainerStyle={s.section}>{children}</ScrollView>
        </View>
      </View>
    </Modal>
  );
}
export function DateField({ label, value, onChange, error, optional, highlighted }: Props) {
  const today = dateAhead(0),
    last = dateAhead(365);
  const [visible, setVisible] = useState(false),
    [era, setEra] = useState<Era>('AD'),
    [cursor, setCursor] = useState(today);
  const grid = monthGrid(cursor, era)!;
  function choose(day: string) {
    onChange(day);
    setVisible(false);
  }
  return (
    <View style={s.group}>
      <Text style={s.label}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        style={[s.row, styles.field]}
        onPress={() => {
          const day = value && value >= today && value <= last ? value : today;
          if (!parts(day, era)) setEra('AD');
          setCursor(day);
          setVisible(true);
        }}
      >
        <CalendarDays color={c.green} size={20} />
        <View style={s.grow}>
          <Text style={s.label}>{value ? displayDate(value, era) : 'All dates'}</Text>
          {value ? <Text style={s.tiny}>{displayDate(value, era === 'AD' ? 'BS' : 'AD')}</Text> : null}
        </View>
        <ChevronRight size={19} color={c.green} />
      </Pressable>
      {error ? <Text style={s.err}>{error}</Text> : null}
      {visible ? (
        <Sheet title={label} close={() => setVisible(false)}>
          <View style={[s.row, { backgroundColor: c.paper, borderRadius: 15, padding: 4 }]}>
            {(['AD', 'BS'] as const).map((k) => (
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: era === k }}
                key={k}
                title={k}
                description={
                  k === 'BS' ? 'Use the Nepali Bikram Sambat calendar.' : 'Use the Gregorian calendar.'
                }
                disabled={!parts(cursor, k)}
                style={[styles.tab, era === k && { backgroundColor: c.pine }]}
                onPress={() => setEra(k)}
              >
                <Text style={[s.label, era === k && { color: c.white }]}>
                  {k === 'AD' ? 'AD · Gregorian' : 'BS · Bikram Sambat'}
                </Text>
              </Pressable>
            ))}
          </View>
          <View style={s.between}>
            {grid.prev >= today && parts(grid.prev, era) ? (
              <Round label="Previous month" icon={ChevronLeft} onPress={() => setCursor(grid.prev)} />
            ) : (
              <View style={{ width: 44 }} />
            )}
            <Text style={s.h}>{grid.label}</Text>
            {grid.next <= last && parts(grid.next, era) ? (
              <Round label="Next month" icon={ChevronRight} onPress={() => setCursor(grid.next)} />
            ) : (
              <View style={{ width: 44 }} />
            )}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {'Sun Mon Tue Wed Thu Fri Sat'.split(' ').map((d) => (
              <Text key={d} style={[s.tiny, { width: '14.285%', textAlign: 'center', marginBottom: 8 }]}>
                {d}
              </Text>
            ))}
            {Array.from({ length: grid.offset }, (_, i) => (
              <View key={i} style={{ width: '14.285%' }} />
            ))}
            {grid.days.map((day, i) => {
              const disabled = day < today || day > last,
                active = day === value,
                shared = !disabled && highlighted?.includes(day);
              return (
                <Pressable
                  key={day}
                  description="Select this calendar date in Nepal time."
                  accessibilityRole="button"
                  accessibilityState={{ disabled, selected: active }}
                  accessibilityLabel={displayDate(day, era) + (shared ? ' · Shared pickups' : '')}
                  disabled={disabled}
                  onPress={() => choose(day)}
                  style={[styles.cell, { width: '14.285%' }]}
                >
                  <View
                    style={[
                      styles.dot,
                      day === today && { borderColor: c.green, borderWidth: 1 },
                      shared && { backgroundColor: c.mint },
                      active && { backgroundColor: c.pine },
                    ]}
                  >
                    <Text style={[s.label, disabled && { opacity: 0.24 }, active && { color: c.white }]}>
                      {i + 1}
                    </Text>
                    {shared ? (
                      <View
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: 3,
                          position: 'absolute',
                          bottom: 3,
                          backgroundColor: active ? c.lime : c.green,
                        }}
                      />
                    ) : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
          {highlighted?.length ? (
            <View style={s.row}>
              <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: c.green }} />
              <Text style={s.tiny}>Other farmers have pickups on these dates</Text>
            </View>
          ) : null}
          <View style={s.between}>
            <Pressable title="Today" onPress={() => choose(today)}>
              <Text style={[s.label, styles.clear]}>Today</Text>
            </Pressable>
            {optional ? (
              <Pressable title="All dates" onPress={() => choose('')}>
                <Text style={[s.label, styles.clear]}>All dates</Text>
              </Pressable>
            ) : null}
          </View>
        </Sheet>
      ) : null}
    </View>
  );
}
export function TimeField({ label, value, onChange, optional, error }: Props) {
  const [open, setOpen] = useState(false),
    [hour, H] = useState(9),
    [minute, M] = useState(0);
  const draft = pad(hour) + ':' + pad(minute);
  function choose(t: string) {
    onChange(t);
    setOpen(false);
  }
  function grid(size: number, step: number, current: number, set: (v: number) => void) {
    return (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {Array.from({ length: size }, (_, i) => i * step).map((n) => (
          <Pressable
            key={n}
            accessibilityRole="button"
            accessibilityLabel={(size === 24 ? 'Hour ' : 'Minute ') + pad(n)}
            onPress={() => set(n)}
            style={[styles.cell, { width: '16.666%' }]}
          >
            <View style={[styles.dot, n === current && { backgroundColor: c.pine }]}>
              <Text style={[s.label, n === current && { color: c.white }]}>{pad(n)}</Text>
            </View>
          </Pressable>
        ))}
      </View>
    );
  }
  return (
    <View style={s.group}>
      <Text style={s.label}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        style={[styles.field, s.row]}
        onPress={() => {
          const [h, m] = (value || '12:00').split(':').map(Number);
          H(h);
          M(m);
          setOpen(true);
        }}
      >
        <Clock3 color={c.green} size={19} />
        <Text style={s.label}>{value || 'Any time'}</Text>
      </Pressable>
      {error ? <Text style={s.err}>{error}</Text> : null}
      {open ? (
        <Sheet title={label} close={() => setOpen(false)}>
          <View style={s.between}>
            <Round
              icon={Minus}
              label="One minute earlier"
              onPress={() => {
                if (!minute) H((hour + 23) % 24);
                M((minute + 59) % 60);
              }}
            />
            <Text style={s.title}>
              {draft} <Text style={s.tiny}>NPT</Text>
            </Text>
            <Round
              icon={Plus}
              label="One minute later"
              onPress={() => {
                if (minute === 59) H((hour + 1) % 24);
                M((minute + 1) % 60);
              }}
            />
          </View>
          <Text style={s.kicker}>Hour · 24 h</Text>
          {grid(24, 1, hour, H)}
          <Text style={s.kicker}>Minutes</Text>
          {grid(12, 5, minute, M)}
          <Button label={'Set ' + draft} onPress={() => choose(draft)} />
          {optional ? (
            <Pressable title="Clear time" onPress={() => choose('')}>
              <Text style={[s.label, styles.clear]}>Clear time</Text>
            </Pressable>
          ) : null}
        </Sheet>
      ) : null}
    </View>
  );
}
