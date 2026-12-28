import { operator } from './fleet.js';
import { randomUUID } from 'node:crypto';
import { openPickup, nepalPickupAt, timeNpt, pickupLabel } from './requests.js';
import { directoryEntry } from './direct.js';
import { verified } from './verification.js';

// One introduction per farmer post and driver, even if the driver changes vehicles.
// Derive both participants from the current post and the vehicle on every call.
export function pair(db, user, requestId, vehicleId, now) {
  const r = db.requests?.find((r) => r.id === requestId);
  const vehicle = db.vehicles?.find((v) => v.id === vehicleId);
  const a = db.tripAssignments?.find((a) => a.requestId === requestId);
  const booked =
    a &&
    db.trips?.find(
      (t) =>
        t.id === a.tripId &&
        t.vehicleId === vehicleId &&
        t.driverId === vehicle?.driverId &&
        ['accepted', 'in_transit'].includes(t.status),
    );
  const driver = db.users.find(
    (u) => u.id === (booked ? operator(booked) : vehicle?.driverId) && u.role === 'driver',
  );
  const farmer = db.users.find((u) => u.id === r?.farmerId && u.role === 'farmer');
  if (!driver || !farmer || !r || !vehicle || r.archivedAt || ![farmer.id, driver.id].includes(user?.id))
    return;
  if (
    db.strictVerification &&
    (!verified(db, driver) ||
      !verified(
        db,
        db.users.find((u) => u.id === vehicle.driverId),
        vehicleId,
      ) ||
      !verified(db, farmer))
  )
    return;
  if (!booked) {
    if (a || !openPickup(r, now) || !r.publishPickup) return;
    const invited = db.offers?.some(
      (o) =>
        o.requestId === r.id &&
        o.vehicleId === vehicleId &&
        o.requestRevision === r.revision &&
        o.status === 'proposed' &&
        Date.parse(o.expiresAt) > now,
    );
    const existing = db.chats?.find(
      (c) => c.requestId === r.id && c.driverId === driver.id && c.vehicleId === vehicleId,
    );
    const initiated = existing?.initiator === farmer.id;
    if (!r.openMatching && !r.allowProposals && !invited) {
      if (
        (user.id !== farmer.id && !initiated) ||
        db.offers?.some(
          (o) =>
            o.requestId === r.id &&
            o.requestRevision === r.revision &&
            o.status === 'proposed' &&
            Date.parse(o.expiresAt) > now,
        )
      )
        return;
    }
    // Keep an accepted conversation open for schedule changes. A new contact
    // still needs a vehicle that fits, or a current invitation from the farmer.
    if (!existing && !invited && !directoryEntry(db, r, vehicle, now).canRequest) return;
  }
  return {
    r,
    driver,
    farmer,
    trip: booked,
    assignment: a,
    booked: !!booked,
    peer: user.id === driver.id ? farmer : driver,
  };
}

export function cleanChats(db, now) {
  if (!db.chats?.length) return;
  const remove = new Set();
  db.chats = db.chats.filter((c) => {
    const r = db.requests?.find((r) => r.id === c.requestId && r.farmerId === c.farmerId);
    const a = db.tripAssignments?.find((a) => a.requestId === c.requestId);
    const t =
      a &&
      db.trips?.find(
        (t) =>
          t.id === a.tripId && operator(t) === c.driverId && ['accepted', 'in_transit'].includes(t.status),
      );
    const pending = db.offers?.find(
      (o) =>
        o.direct &&
        o.requestId === r?.id &&
        o.requestRevision === r?.revision &&
        o.status === 'proposed' &&
        Date.parse(o.expiresAt) > now,
    );
    const privatePost = r && !r.openMatching && !r.allowProposals;
    const contactAllowed =
      !privatePost ||
      c.initiator === r.farmerId ||
      db.offers?.some(
        (o) =>
          o.requestId === r.id &&
          o.driverId === c.driverId &&
          o.requestRevision === r.revision &&
          o.status === 'proposed' &&
          Date.parse(o.expiresAt) > now,
      );
    const active =
      r &&
      (!pending || pending.driverId === c.driverId) &&
      db.users.some((u) => u.id === c.driverId) &&
      db.users.some((u) => u.id === c.farmerId) &&
      ((t && ['assigned', 'in_transit'].includes(r.status)) ||
        (!a &&
          contactAllowed &&
          r.publishPickup &&
          openPickup(r, now) &&
          db.vehicles?.some((v) => v.id === c.vehicleId && v.driverId === c.driverId)));
    if (!active) remove.add(c.id);
    const currentVehicle = t?.vehicleId ?? pending?.vehicleId;
    if (currentVehicle && currentVehicle !== c.vehicleId) {
      c.vehicleId = currentVehicle;
      for (const n of db.notifications ?? []) if (n.data?.chatId === c.id) n.data.vehicleId = currentVehicle;
    }
    return !!active;
  });
  if (remove.size) db.notifications = (db.notifications ?? []).filter((n) => !remove.has(n.data?.chatId));
}

// A proposal is valid only for the participants and exact booking that were reviewed.
export function pendingTime(chat, resolved, now) {
  const p = chat?.proposal;
  const { r, trip } = resolved;
  return p &&
    trip?.status === 'accepted' &&
    p.tripId === trip.id &&
    p.tripRevision === (trip.revision ?? 1) &&
    p.requestRevision === (r.revision ?? 1) &&
    Date.parse(p.until) > now
    ? p
    : undefined;
}
export function recordMessage(db, chat, user, peer, r, text, title, now, announce) {
  chat.messages.push({ id: randomUUID(), sender: user.id, text, at: new Date(now).toISOString() });
  chat.messages = chat.messages.slice(-100);
  chat.updatedAt = new Date(now).toISOString();
  db.notifications = (db.notifications ?? []).filter(
    (n) => !(n.data?.chatId === chat.id && n.userId === peer.id),
  );
  announce(db, peer.id, title, user.name + ' · ' + r.productName, {
    screen: 'chat',
    chatId: chat.id,
    id: r.id,
    vehicleId: chat.vehicleId,
  });
}
export function pickupChat(db, user, requestId, vehicleId, now, input, announce) {
  const resolved = pair(db, user, requestId, vehicleId, now);
  if (!resolved) return { status: 404, error: 'This pickup conversation is closed or unavailable.' };
  const { r, driver, farmer, peer, booked, trip, assignment } = resolved;
  let chat = db.chats?.find((c) => c.requestId === requestId && c.driverId === driver.id);
  const state = () =>
    chat?.state === 'declined'
      ? 'declined'
      : booked || chat?.state === 'accepted'
        ? 'connected'
        : !chat
          ? 'new'
          : chat.initiator === user.id
            ? 'waiting'
            : 'incoming';
  if (input !== undefined) {
    const previous = state();
    const action = input?.action;
    let title;
    if (
      ['send', 'clarify', 'confirm_time', 'propose_time', 'decline_time', 'withdraw_time'].includes(action)
    ) {
      let text = typeof input.text === 'string' ? input.text.trim() : '';
      const pending = pendingTime(chat, resolved, now);
      let proposal;
      if (action === 'clarify')
        text = 'Could you confirm the meeting point and a nearby landmark for this pickup?';
      else if (action !== 'send') {
        if (trip?.status !== 'accepted' || r.status !== 'assigned')
          return { status: 409, error: 'Time changes close when the trip starts.' };
        if (action === 'confirm_time') {
          if (!assignment.estimatedAt || trip.needsReplan || pending || input.revision !== trip.revision)
            return { status: 409, error: 'Refresh the schedule before confirming.' };
          text =
            'I confirm pickup on ' + trip.pickupDate + ' at ' + timeNpt(assignment.estimatedAt) + ' NPT.';
          title = 'Pickup time confirmed';
        } else if (action === 'propose_time') {
          if (pending || input.revision !== trip.revision)
            return { status: 409, error: 'Check the latest booking and any open time request.' };
          const from = nepalPickupAt(trip.pickupDate, input.from),
            until = nepalPickupAt(trip.pickupDate, input.until);
          if (
            !from ||
            !until ||
            Date.parse(until) <= Math.max(now, Date.parse(from)) ||
            (r.deliverBy && Date.parse(from) >= Date.parse(r.deliverBy))
          )
            return { status: 400, error: 'Choose a same-day window with time left before delivery.' };
          proposal = {
            id: randomUUID(),
            tripId: trip.id,
            tripRevision: trip.revision,
            requestRevision: r.revision ?? 1,
            sender: user.id,
            from,
            until,
          };
          text =
            'Requested pickup on ' +
            trip.pickupDate +
            ' from ' +
            timeNpt(from) +
            ' to ' +
            timeNpt(until) +
            ' NPT.';
          title = 'New pickup time requested';
        } else {
          if (
            !pending ||
            pending.id !== input.proposalId ||
            (pending.sender === user.id) !== (action === 'withdraw_time')
          )
            return { status: 409, error: 'This time request is no longer available.' };
          text = action === 'withdraw_time' ? 'Time request withdrawn.' : 'Time request declined.';
          title = text;
        }
      }
      if (!text || text.length > 500) return { status: 400, error: 'Enter 1 to 500 characters.' };
      if (previous !== 'new' && previous !== 'connected')
        return {
          status: 409,
          error:
            previous === 'declined'
              ? 'This message request was declined.'
              : 'Wait for this request to be accepted.',
        };
      if (!chat) {
        chat = {
          id: randomUUID(),
          requestId,
          vehicleId,
          driverId: driver.id,
          farmerId: farmer.id,
          initiator: user.id,
          state: booked ? 'accepted' : 'pending',
          messages: [],
        };
        (db.chats ??= []).push(chat);
      }
      if (proposal) chat.proposal = proposal;
      if (action === 'withdraw_time' || action === 'decline_time') delete chat.proposal;
      recordMessage(
        db,
        chat,
        user,
        peer,
        r,
        text,
        title ?? (previous === 'new' ? 'Message request' : 'New message'),
        now,
        announce,
      );
    } else if (action === 'accept' || action === 'decline') {
      if (previous !== 'incoming')
        return { status: 409, error: 'Only the recipient can answer a pending request.' };
      chat.state = action === 'accept' ? 'accepted' : 'declined';
      if (action === 'decline') chat.messages = [];
      title = action === 'accept' ? 'Message request accepted' : 'Message request declined';
    } else return { status: 400, error: 'Invalid message action.' };
    if (action === 'accept' || action === 'decline') {
      chat.updatedAt = new Date(now).toISOString();
      db.notifications = (db.notifications ?? []).filter(
        (n) => !(n.data?.chatId === chat.id && n.userId === peer.id),
      );
      announce(db, peer.id, title, user.name + ' · ' + r.productName, {
        screen: 'chat',
        chatId: chat.id,
        id: requestId,
        vehicleId,
      });
    }
  }
  const p = pendingTime(chat, resolved, now);
  return {
    status: 200,
    booking:
      trip?.status === 'accepted'
        ? {
            revision: trip.revision ?? 1,
            date: trip.pickupDate,
            window: pickupLabel(r),
            suggestedAt: trip.needsReplan ? undefined : assignment.estimatedAt,
          }
        : undefined,
    proposal: p
      ? { id: p.id, from: timeNpt(p.from), until: timeNpt(p.until), mine: p.sender === user.id }
      : undefined,
    peer: peer.name,
    product: r.productName,
    market: r.marketName,
    state: state(),
    messages: (chat?.messages ?? []).map(({ id, sender, text, at }) => ({
      id,
      text,
      at,
      mine: sender === user.id,
    })),
  };
}

export function listChats(db, user, now) {
  return (db.chats ?? [])
    .filter((c) => c.state !== 'declined' && [c.farmerId, c.driverId].includes(user.id))
    .flatMap((c) => {
      const info = pair(db, user, c.requestId, c.vehicleId, now);
      return info
        ? [
            {
              requestId: c.requestId,
              vehicleId: c.vehicleId,
              peer: info.peer.name,
              product: info.r.productName,
              market: info.r.marketName,
              updatedAt: c.updatedAt,
              waiting: !info.booked && c.state === 'pending',
              incoming: !info.booked && c.state === 'pending' && user.id !== c.initiator,
            },
          ]
        : [];
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
