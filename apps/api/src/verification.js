import { documentsFor, documentSubmission } from './documents.js';
import { randomUUID } from 'node:crypto';
import { tokenDigest } from './auth.js';

const credentials = () => [
  process.env.TWILIO_ACCOUNT_SID,
  process.env.TWILIO_AUTH_TOKEN,
  process.env.TWILIO_VERIFY_SERVICE_SID,
];
export function configured() {
  return credentials().every(Boolean);
}
export async function smsProvider(phone, code, sid) {
  const [account, secret, service] = credentials();
  if (!configured()) throw Error('SMS unavailable');
  const response = await fetch(
    'https://verify.twilio.com/v2/Services/' +
      encodeURIComponent(service) +
      (code ? '/VerificationCheck' : '/Verifications'),
    {
      method: 'POST',
      headers: { Authorization: 'Basic ' + Buffer.from(account + ':' + secret).toString('base64') },
      body: new URLSearchParams(code ? { VerificationSid: sid, Code: code } : { To: phone, Channel: 'sms' }),
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!response.ok) throw Error('SMS verification failed');
  const data = await response.json();
  if (data.to !== phone) return false;
  return code ? data.status === 'approved' && data.sid === sid : data.status === 'pending' && data.sid;
}
// A pending registration for another truck must not suspend an approved vehicle.
export function approval(user) {
  return user?.review?.status === 'approved' ? user.review : user?.review?.prior;
}
export function verified(db, user, vehicleId) {
  const approved = approval(user);
  return (
    !!approved &&
    ((db.strictVerification && db.requirePhone === false) || !!user.phoneVerifiedAt) &&
    (!vehicleId || !!approved.vehicleIds?.includes(vehicleId))
  );
}
const vehicles = (db, id) => (db.vehicles ?? []).filter((v) => v.driverId === id);
const invalid = { status: 409, error: 'Refresh your account and try again.' };
const denied = { status: 403, error: 'Access denied.' };
const offline = {
  status: 503,
  error: 'SMS verification unavailable. Check provider settings or try again later.',
};
const contact = (user) => (user.phoneVerifiedAt ? '•••• ' + user.phone.slice(-4) : undefined);
export function createVerification({ store, now, limiter, sms, strict, requirePhone, announce, commit }) {
  return async (req, path, bodyJson) => {
    const preview = /^\/api\/admin\/reviews\/([a-f0-9-]{36})\/documents$/.exec(path);
    const admin = path === '/api/admin/reviews' || !!preview;
    const match = /^\/api\/auth\/identity(?:\/(send|confirm|submit))?$/.exec(path);
    if (!admin && !match) return;
    const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization ?? '')?.[1];
    if (!token) return { status: 401, error: 'Sign in again.' };
    const digest = tokenDigest(token);
    function account(db) {
      const s = db.sessions.find((s) => s.tokenHash === digest && Date.parse(s.expiresAt) > now());
      return s && db.users.find((u) => u.id === s.userId);
    }
    const db = await store.read(),
      user = account(db);
    if (!user) return { status: 401, error: 'Sign in again.' };
    if (admin !== (user.role === 'admin')) return denied;
    if (preview) {
      if (req.method !== 'GET') return { status: 405, error: 'Method not allowed.' };
      const target = db.users.find((u) => u.review?.id === preview[1] && u.review.status === 'pending');
      if (!target?.review.photos) return { status: 404, error: 'Documents are no longer available.' };
      const fields = documentsFor(
        target,
        vehicles(db, target.id).filter((v) => target.review.vehicleIds.includes(v.id)),
      );
      return {
        status: 200,
        documents: fields.map((d) => ({ label: d.label, photo: target.review.photos[d.key] })),
      };
    }
    if (req.method === 'GET' && !match?.[1]) {
      if (admin)
        return {
          status: 200,
          strict,
          requirePhone,
          reviews: db.users
            .filter((u) => u.review?.status === 'pending')
            .map((u) => ({
              id: u.review.id,
              name: u.name,
              role: u.role,
              email: u.email,
              phone: contact(u),
              district: u.review.district,
              submittedAt: u.review.submittedAt,
              checklist: documentsFor(
                u,
                vehicles(db, u.id).filter((v) => u.review.vehicleIds.includes(v.id)),
              ).map((d) => d.label),
              hasPhotos: !!u.review.photos,
              vehicles: vehicles(db, u.id)
                .filter((v) => u.review.vehicleIds.includes(v.id))
                .map((v) => ({
                  plate: v.registrationPlate,
                  kg: v.maximumWeightKg,
                  type: v.vehicleType,
                  body: v.bodyType,
                })),
            })),
        };
      return {
        status: 200,
        strict,
        requirePhone,
        feedback: user.review?.feedback,
        smsEnabled: sms !== smsProvider || configured(),
        phone: contact(user),
        sent: !!user.challenge?.sid && user.challenge.until > now(),
        review: user.review?.status,
        verified: verified(db, user),
        district: user.review?.district,
        documents: documentsFor(user, vehicles(db, user.id)),
        vehicleCount: vehicles(db, user.id).length,
        hasApprovedVehicle: vehicles(db, user.id).some((v) => approval(user)?.vehicleIds?.includes(v.id)),
        newVehicle: vehicles(db, user.id).some((v) => !approval(user)?.vehicleIds?.includes(v.id)),
      };
    }
    if (req.method !== 'POST') return { status: 405, error: 'Method not allowed.' };
    const input = (await bodyJson(req, match?.[1] === 'submit' ? 8000000 : undefined)) ?? {};
    const save = (fn) =>
      commit((data) => {
        const fresh = account(data);
        return fresh?.id === user.id && fresh.role === user.role ? fn(data, fresh) : denied;
      });
    const stamp = () => new Date(now()).toISOString();
    if (admin)
      return save((data) => {
        const candidate = data.users.find((u) => u.review?.id === input.id && u.review?.status === 'pending');
        if (!candidate || !['approved', 'rejected'].includes(input.decision)) return invalid;
        if (input.decision === 'approved' && input.checked !== true)
          return { status: 400, error: 'Confirm the original documents first.' };
        const feedback = typeof input.feedback === 'string' ? input.feedback.trim() : '';
        if (feedback.length > 240) return { status: 400, error: 'Keep the reason within 240 characters.' };
        if (input.decision === 'approved') delete candidate.review.prior;
        else candidate.review.feedback = feedback || 'Please check your documents and submit again.';
        delete candidate.review.photos;
        Object.assign(candidate.review, { status: input.decision, by: user.id, at: stamp() });
        announce(
          data,
          candidate.id,
          input.decision === 'approved' ? 'Documents approved' : 'Review needed',
          candidate.review.feedback ?? 'Your documents have been approved. Open Profile for details.',
          { screen: 'profile' },
        );
        return { status: 200, review: input.decision };
      });
    if (!limiter('identity:' + user.id)) return { status: 429, error: 'Try again later.' };
    if (match[1] === 'submit')
      return save((data, u) => {
        const district = typeof input.district === 'string' ? input.district.trim() : '';
        const vehicleIds = vehicles(data, u.id).map((v) => v.id);
        if (
          u.review?.status === 'pending' ||
          (u.review?.status === 'approved' && !vehicleIds.some((id) => !u.review.vehicleIds.includes(id)))
        )
          return invalid;
        if (requirePhone && !u.phoneVerifiedAt) return { status: 403, error: 'Verify your phone first.' };
        if (district.length < 2 || district.length > 80)
          return { status: 400, error: 'Enter your district.' };
        if (u.role === 'driver' && !vehicleIds.length && !input.driverOnly)
          return { status: 400, error: 'Add your vehicle first.' };
        const submission = documentSubmission(u, vehicles(data, u.id), input.photos);
        if (submission.error) return { status: 400, error: submission.error };
        const prior = approval(u);
        u.review = {
          ...(prior ? { prior } : {}),
          id: randomUUID(),
          district,
          vehicleIds,
          status: 'pending',
          submittedAt: stamp(),
          ...submission,
        };
        for (const admin of data.users.filter((a) => a.role === 'admin'))
          announce(data, admin.id, 'Documents to review', u.name + ' · ' + u.role, { screen: 'reviews' });
        return { status: 200, review: 'pending' };
      });
    if (user.phoneVerifiedAt) return invalid;
    if (match[1] === 'send') {
      if (sms === smsProvider && !configured()) return offline;
      const phone = String(input.phone ?? '')
        .replace(/[ -]/g, '')
        .replace(/^(?:\+?977)?(9\d{9})$/, '+977$1');
      if (!/^\+9779\d{9}$/.test(phone)) return { status: 400, error: 'Enter a Nepal mobile number.' };
      if (!limiter('sms:' + phone) || !limiter('sms-ip:' + req.socket.remoteAddress))
        return { status: 429, error: 'Try again later.' };
      const key = randomUUID();
      const ready = await save((data, u) => {
        if (
          data.users.some(
            (v) => v.phone === phone || (v.challenge?.phone === phone && v.challenge.sentAt > now() - 60000),
          ) ||
          u.challenge?.sentAt > now() - 60000
        )
          return { status: 429, error: 'Number unavailable or recently requested.' };
        u.challenge = { key, phone, sentAt: now(), until: now() + 600000, attempts: 0 };
        return { status: 200 };
      });
      if (ready.status !== 200) return ready;
      try {
        const sid = await sms(phone);
        if (!sid) return offline;
        return save((data, u) => {
          if (u.challenge?.key !== key) return invalid;
          u.challenge.sid = sid;
          return { status: 200, sent: true };
        });
      } catch {
        return offline;
      }
    }
    if (match[1] !== 'confirm' || typeof input.code !== 'string' || !/^\d{4,10}$/.test(input.code ?? ''))
      return { status: 400, error: 'Enter the SMS code.' };
    const challenge = user.challenge;
    const ready = await save((data, u) => {
      if (
        !challenge?.sid ||
        challenge.key !== u.challenge?.key ||
        u.challenge.until <= now() ||
        u.challenge.attempts >= 5
      )
        return invalid;
      u.challenge.attempts++;
      return { status: 200 };
    });
    if (ready.status !== 200) return ready;
    try {
      if (!(await sms(challenge.phone, input.code, challenge.sid)))
        return { status: 400, error: 'Invalid SMS code.' };
    } catch {
      return offline;
    }
    return save((data, u) => {
      if (
        u.challenge?.key !== challenge.key ||
        u.challenge.until <= now() ||
        data.users.some((v) => v.phone === challenge.phone)
      )
        return invalid;
      u.phone = challenge.phone;
      u.phoneVerifiedAt = stamp();
      delete u.challenge;
      return { status: 200, confirmed: true };
    });
  };
}
