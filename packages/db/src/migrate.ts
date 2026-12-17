import { openDatabase } from './index';
if (!process.env.DATABASE_URL) throw Error('Set DATABASE_URL to migrate a PostgreSQL server.');
const connection = await openDatabase(process.env.DATABASE_URL, undefined, true);
await connection.close();
