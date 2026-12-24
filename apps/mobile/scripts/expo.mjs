// Every workspace can run its own Expo CLI while sharing the laptop's existing .env.
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const env = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(env)) process.loadEnvFile(env);
const cli = createRequire(import.meta.url).resolve('expo/bin/cli');
process.argv[1] = cli;
await import(cli);
