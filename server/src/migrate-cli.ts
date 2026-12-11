import { loadConfig } from './config.ts';
import { createPool } from './db.ts';
import { migrate } from './migrate.ts';

const pool = createPool(loadConfig().databaseUrl);
const ran = await migrate(pool);
console.log(ran.length ? `Ran ${ran.join(', ')}` : 'Database is up to date');
await pool.end();
