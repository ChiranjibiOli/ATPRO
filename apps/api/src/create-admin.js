import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { JsonStore } from './store.js';
import { createAdmin } from './admin.js';

if (!process.stdin.isTTY) throw new Error('Run interactively in your API terminal.');
const store = new JsonStore(
  process.env.ATPRO_DATA_FILE ?? fileURLToPath(new URL('../data/auth.json', import.meta.url)),
);
let hidden = false;
const output = new Writable({
  write(chunk, _, done) {
    if (!hidden) process.stdout.write(chunk);
    done();
  },
});
const prompt = createInterface({ input: process.stdin, output, terminal: true, historySize: 0 });
try {
  const name = await prompt.question('Admin name: ');
  const email = await prompt.question('Email: ');
  hidden = true;
  process.stdout.write('Password (12–128 characters, hidden): ');
  const password = await prompt.question('');
  process.stdout.write('\nRepeat password: ');
  const confirm = await prompt.question('');
  process.stdout.write('\n');
  if (password !== confirm) throw new Error('Passwords do not match.');
  await createAdmin(store, { name, email, password });
  console.log('Admin created. Start the API and sign in as Admin.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  prompt.close();
}
