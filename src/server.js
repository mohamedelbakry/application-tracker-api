import { createServer } from 'node:http';
import { createApp } from './app.js';
import { migrate, openDatabase } from './db.js';

const port = Number(process.env.PORT ?? 3000);
const dbFile = process.env.DB_PATH ?? 'data.sqlite';

const db = openDatabase(dbFile);
const applied = await migrate(db);
if (applied.length) console.log(`applied migrations: ${applied.join(', ')}`);

const server = createServer(createApp({ db }));

server.listen(port, () => {
  console.log(`application-tracker-api listening on http://localhost:${port}`);
  console.log(`database: ${dbFile}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => {
      db.close();
      process.exit(0);
    });
  });
}
