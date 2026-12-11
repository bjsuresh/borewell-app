import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createPool } from './db.ts';
import { migrate } from './migrate.ts';

const config = loadConfig();
const pool = createPool(config.databaseUrl);

const ran = await migrate(pool);
if (ran.length) console.log(`Database updated: ${ran.join(', ')}`);

const app = await buildApp(config, pool);
await app.listen({ host: '0.0.0.0', port: config.port });

// Render sends SIGTERM when it replaces or stops the instance: finish open requests first.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, async () => {
    await app.close();
    await pool.end();
    process.exit(0);
  });
}
