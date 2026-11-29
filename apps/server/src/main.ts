import 'reflect-metadata';
import { createApp } from './bootstrap/create-app.js';
import { listen } from './bootstrap/listen.js';
import { loadConfig } from './platform/config/load-config.js';

const loaded = loadConfig(process.env);
if (!loaded.ok) {
  for (const problem of loaded.error) process.stderr.write(`${problem}\n`);
  process.exit(1);
}

const app = await createApp(loaded.value);
app.enableShutdownHooks();
await listen(app, loaded.value);
