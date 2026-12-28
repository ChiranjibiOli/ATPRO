import React, { useState } from 'react';
import { View, Text } from 'react-native';
import { MessageCircle } from 'lucide-react-native';
import { apiRequest } from '../auth/client';
import { useFeed, useNav, useTask } from '../navigation';
import { TimeField } from './Schedule';
import { when, nepal } from '../domain/forms';
import { Page, Button, s, c, Note, Field, Link, confirmAction } from './ui';
import { HelpPress } from './Help';

type Thread = { peer: string; product: string; market: string };
type Chat = Thread & {
  state: 'new' | 'incoming' | 'waiting' | 'connected' | 'declined';
  booking?: { date: string; revision: number; window: string; suggestedAt?: string };
  proposal?: { id: string; mine: boolean; from: string; until: string };
  messages: { id: string; mine: boolean; text: string; at: string }[];
};
type Row = Thread & {
  requestId: string;
  vehicleId: string;
  updatedAt: string;
  incoming: boolean;
  waiting: boolean;
};
export function MessageLink({ id, vehicleId }: { id: string; vehicleId: string }) {
  const { go, app } = useNav();
  return (
    <Link
      label={app === 'driver' ? 'Message farmer' : 'Message driver'}
      onPress={() => go({ name: 'chat', id, vehicleId })}
    />
  );
}

export function Messages() {
  const { go, token } = useNav();
  const feed = useFeed(() => apiRequest<{ chats: Row[] }>('/api/auth/chats', 'GET', undefined, token), 8000);
  return (
    <Page title="Messages" feed={feed}>
      {feed.data && !feed.data.chats.length ? (
        <Note message="Start a conversation from a pickup or a driver’s profile on your request." />
      ) : null}
      {feed.data?.chats.map((x) => (
        <HelpPress
          key={x.requestId + x.vehicleId}
          title={x.peer}
          description="Open the conversation for this pickup."
          style={s.card}
          onPress={() => go({ name: 'chat', id: x.requestId, vehicleId: x.vehicleId })}
        >
          <View style={s.between}>
            <Text style={[s.h, s.grow]}>{x.peer}</Text>
            <MessageCircle size={20} color={c.green} />
          </View>
          <Text style={s.label}>
            {x.product} · {x.market}
          </Text>
          <Text style={s.tiny}>
            {x.incoming ? 'Review request' : x.waiting ? 'Awaiting reply' : 'Connected'} · {when(x.updatedAt)}
          </Text>
        </HelpPress>
      ))}
      <Text style={s.tiny}>Conversations close when the pickup is cancelled or delivered.</Text>
    </Page>
  );
}
export function PickupChat({ id, vehicleId }: { id: string; vehicleId: string }) {
  const { token } = useNav(),
    task = useTask();
  const [text, setText] = useState('');
  const url = '/api/auth/chats/' + encodeURIComponent(id) + '/' + encodeURIComponent(vehicleId);
  const feed = useFeed(() => apiRequest<Chat>(url, 'GET', undefined, token), 5000);
  const room = feed.error ? undefined : feed.data;
  const [editing, setEditing] = useState(false);
  const [from, setFrom] = useState('09:00'),
    [until, setUntil] = useState('10:00');
  const proposal = room?.proposal,
    booking = room?.booking;
  const locked = task.busy || feed.busy;
  function submit(
    action:
      | 'send'
      | 'accept'
      | 'decline'
      | 'clarify'
      | 'approve_time'
      | 'withdraw_time'
      | 'decline_time'
      | 'confirm_time'
      | 'propose_time',
  ) {
    void task.run(
      () =>
        apiRequest<Chat>(
          url,
          'POST',
          {
            action,
            text: action === 'send' ? text : undefined,
            from,
            until,
            revision: booking?.revision,
            proposalId: proposal?.id,
          },
          token,
        ),
      () => {
        if (action === 'send') setText('');
        setEditing(false);
        void feed.refresh();
      },
    );
  }
  return (
    <Page title={room?.peer ?? 'Conversation'} feed={feed}>
      {room ? (
        <View style={s.section}>
          <View style={s.between}>
            <Text style={s.label}>
              {room.product} · {room.market}
            </Text>
            <Text style={s.tiny}>{room.state === 'connected' ? 'Connected' : 'Message request'}</Text>
          </View>
          <View style={s.line} />
          {room.state === 'new' ? (
            <Text style={s.body}>
              Send one introduction. You can continue when they accept the chat or book this pickup.
            </Text>
          ) : null}
          {booking && room.state === 'connected' ? (
            <View style={s.card}>
              <Text style={s.tiny}>Booked · {booking.date} · Nepal time</Text>
              <Text style={s.h}>
                {booking.suggestedAt
                  ? 'Pickup around ' + nepal(booking.suggestedAt).slice(11, 16)
                  : 'Pickup time pending'}
              </Text>
              <Text style={s.body}>Window · {booking.window}</Text>
              <View style={s.line} />
              {proposal ? (
                <>
                  <Text style={s.label}>
                    {proposal.mine ? 'You requested' : room.peer + ' requests'} {proposal.from}–
                    {proposal.until}
                  </Text>
                  {proposal.mine ? (
                    <>
                      <Text style={s.tiny}>Waiting for {room.peer} to approve the new window.</Text>
                      <Button
                        label="Withdraw request"
                        variant="secondary"
                        disabled={locked}
                        onPress={() => submit('withdraw_time')}
                      />
                    </>
                  ) : (
                    <>
                      <Text style={s.tiny}>The time changes only if every stop still fits.</Text>
                      <Button
                        label="Approve & check route"
                        busy={task.busy}
                        disabled={locked}
                        onPress={() =>
                          confirmAction(
                            'Change pickup window?',
                            booking.date +
                              ' · ' +
                              proposal.from +
                              '–' +
                              proposal.until +
                              ' NPT. Everyone affected will get updated times if the route fits.',
                            'Approve',
                            () => submit('approve_time'),
                          )
                        }
                      />
                      <Link label="Decline change" disabled={locked} onPress={() => submit('decline_time')} />
                    </>
                  )}
                </>
              ) : editing ? (
                <>
                  <Text style={s.label}>New pickup window</Text>
                  <View style={s.row}>
                    <View style={s.grow}>
                      <TimeField label="From" value={from} onChange={setFrom} />
                    </View>
                    <View style={s.grow}>
                      <TimeField label="Until" value={until} onChange={setUntil} />
                    </View>
                  </View>
                  <Text style={s.tiny}>
                    {until <= from
                      ? 'Choose a later end time.'
                      : 'Your current time stays until ' + room.peer + ' approves.'}
                  </Text>
                  <Button
                    label="Send proposal"
                    busy={task.busy}
                    disabled={locked || until <= from}
                    onPress={() => submit('propose_time')}
                  />
                  <Link label="Cancel" disabled={locked} onPress={() => setEditing(false)} />
                </>
              ) : (
                <>
                  {booking.suggestedAt ? (
                    <Button
                      label="Confirm pickup time"
                      disabled={locked}
                      onPress={() => submit('confirm_time')}
                    />
                  ) : null}
                  <Button
                    label="Request time change"
                    disabled={locked}
                    variant="secondary"
                    onPress={() => setEditing(true)}
                  />
                </>
              )}
            </View>
          ) : null}
          {(room.state === 'connected' || room.state === 'new') && !editing ? (
            <Link
              label="Request location clarification"
              disabled={locked}
              onPress={() => submit('clarify')}
            />
          ) : null}
          <Note message={task.error} error />
          {room.messages.map((m) => (
            <View
              key={m.id}
              style={{
                backgroundColor: m.mine ? c.pine : c.white,
                borderWidth: 1,
                borderColor: m.mine ? c.pine : c.line,
                borderRadius: 16,
                padding: 13,
                gap: 5,
                maxWidth: '88%',
                alignSelf: m.mine ? 'flex-end' : 'flex-start',
              }}
            >
              <Text selectable style={[s.body, { color: m.mine ? c.white : c.pine }]}>
                {m.text}
              </Text>
              <Text style={[s.tiny, m.mine && { color: '#c1e4d4' }]}>{when(m.at)} NPT</Text>
            </View>
          ))}
          {room.state === 'incoming' ? (
            <>
              <Text style={s.tiny}>Accepting chat lets you exchange messages. Booking stays separate.</Text>
              <Button label="Accept chat" busy={task.busy} onPress={() => submit('accept')} />
              <Button
                variant="secondary"
                label="Decline chat"
                disabled={task.busy}
                onPress={() => submit('decline')}
              />
            </>
          ) : room.state === 'waiting' ? (
            <Note message="Message sent. Waiting for acceptance." />
          ) : room.state === 'declined' ? (
            <Note message="This chat request was declined." />
          ) : (
            <>
              <Field
                label="Message"
                value={text}
                multiline
                maxLength={500}
                editable={!task.busy}
                onChangeText={setText}
                placeholder="Ask about pickup time or space"
              />
              <Button
                icon={MessageCircle}
                label={room.state === 'new' ? 'Send request' : 'Send message'}
                disabled={!text.trim() || feed.busy}
                busy={task.busy}
                onPress={() => submit('send')}
              />
            </>
          )}
          <Text style={s.tiny}>
            Chat clears at delivery or cancellation. Keep personal information private.
          </Text>
        </View>
      ) : null}
    </Page>
  );
}
