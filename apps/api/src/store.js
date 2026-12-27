import { readFile, writeFile, rename, mkdir, unlink } from 'node:fs/promises';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
const empty = () => ({ users: [], sessions: [] });
async function saveFile(path, data) {
  const temp = path + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temp, JSON.stringify(data, null, 2), { mode: 0o600, flag: 'wx' });
    await rename(temp, path);
  } catch (error) {
    await unlink(temp).catch(() => {});
    throw error;
  }
}
export class JsonStore {
  constructor(path) {
    this.path = path;
    this.queue = Promise.resolve();
  }
  async read() {
    try {
      return JSON.parse(await readFile(this.path, 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return empty();
      throw error;
    }
  }
  async transaction(action) {
    const next = this.queue
      .catch(() => {})
      .then(async () => {
        const data = await this.read();
        const result = await action(data);
        if (result?.write) {
          await mkdir(dirname(this.path), { recursive: true });
          // One private pre-reset copy. Abort the reset if the copy cannot be written.
          if (result.backup) {
            const before = await this.read();
            before.sessions = [];
            // Do not retain temporary messages in a demo reset backup.
            delete before.chats;
            if(before.notifications)before.notifications=before.notifications.filter(e=>!e.data?.chatId);
            for (const u of before.users) {
            delete u.challenge;
            if (u.review?.photos) {
              delete u.review.photos;
              u.review.method='in_person';
            }
          }
            await saveFile(this.path + '.before-reset.bak', before);
          }
          await saveFile(this.path, data);
        }
        return result?.value;
      });
    this.queue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }
}
