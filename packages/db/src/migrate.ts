import { openDatabase } from './index';
import { seedDemo } from '../seed';
if (!process.env.DATABASE_URL) throw Error('Set DATABASE_URL to migrate a PostgreSQL server.');
const connection = await openDatabase(process.env.DATABASE_URL, undefined, true);
// The optional judges' account, created only when DEMO_USER_PASSWORD is set.
if (process.env.DEMO_USER_PASSWORD) await seedDemo(connection.db, process.env.DEMO_USER_PASSWORD);
await connection.close();
