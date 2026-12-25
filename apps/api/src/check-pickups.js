// Local, read-only support command. No personal details, tokens or map pins.
import { fileURLToPath } from 'node:url';
import { JsonStore } from './store.js';
import { openPickup, pickupWindowEnd } from './requests.js';

const store = new JsonStore(
  process.env.ATPRO_DATA_FILE ?? fileURLToPath(new URL('../data/auth.json', import.meta.url)),
);
const db = await store.read();
const now = Date.now();
const nepal = (time) => new Date(time + 345 * 60000).toISOString().slice(0, 16).replace('T', ' ');
const rows = (db.requests ?? []).map((r) => {
  let board;
  if (r.status !== 'pending') board = 'Off board · ' + r.status;
  else if (!openPickup(r, now)) board = 'Closed · edit pickup time or deadline';
  else if (!r.pickupCoordinates || !r.marketCoordinates) board = 'Visible · add both pins for booking';
  else board = r.openMatching ? 'Visible · open matching' : r.allowProposals?'Visible · review offers':'Visible · invite only';
  return {
    produce: r.productName,
    kg: r.quantityKg,
    ready: nepal(Date.parse(r.pickupAt)),
    closes: nepal(Math.min(pickupWindowEnd(r), r.deliverBy ? Date.parse(r.deliverBy) : Infinity)),
    board,
  };
});
console.log('Nepal time', nepal(now));
if (rows.length) console.table(rows);
else console.log('No requests saved here. Check that the apps use this API and the same ATPRO_DATA_FILE.');
