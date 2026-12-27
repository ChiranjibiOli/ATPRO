import React, { useState } from 'react';
import { View, Text } from 'react-native';
import { MessageCircle } from 'lucide-react-native';
import { apiRequest } from '../auth/client';
import { useFeed, useNav, useTask } from '../navigation';
import { when } from '../domain/forms';
import { Page, Button, s, c, Note, Field, Link } from './ui';
import { HelpPress } from './Help';

type Thread = { peer: string; product: string; market: string };
type Chat = Thread & {
  state: 'new' | 'incoming' | 'waiting' | 'connected' | 'declined';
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
  function submit(action: 'send' | 'accept' | 'decline') {
    void task.run(
      () => apiRequest<Chat>(url, 'POST', { action, text }, token),
      () => {
        setText('');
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
          <Note message={task.error} error />
          <Text style={s.tiny}>
            Chat clears at delivery or cancellation. Keep personal information private.
          </Text>
        </View>
      ) : null}
    </Page>
  );
}
