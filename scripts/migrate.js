import { migrate, openDatabase } from '../src/db.js';

const dbFile = process.env.DB_PATH ?? 'data.sqlite';
const db = openDatabase(dbFile);
const applied = await migrate(db);

if (applied.length === 0) {
  console.log('nothing to do, schema is up to date');
} else {
  for (const file of applied) console.log(`applied ${file}`);
}
db.close();
