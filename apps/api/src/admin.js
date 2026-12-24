import { newUser, passwordHash, validateRegistration } from './auth.js';

// Only used by the local operator command. Never expose as an HTTP route.
export async function createAdmin(store, input) {
  const { clean, errors } = validateRegistration({ ...input, role: 'admin' }, ['admin']);
  if (Object.keys(errors).length) throw new Error(Object.values(errors).join(' '));
  const hash = await passwordHash(input.password);
  await store.transaction((db) => {
    if (db.users.some((u) => u.email === clean.email)) throw new Error('Email already in use.');
    db.users.push(newUser(clean, hash));
    return { write: true };
  });
}
