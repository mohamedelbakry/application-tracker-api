# Application Tracker API

A small REST API for keeping track of job applications: what you applied to, when, and how each one is going.

It is plain JavaScript on Node.js with a SQLite database. There are **no dependencies to install**, so you can run it in about a minute.

```bash
node --version   # needs 22.5 or newer, for the built-in SQLite module
npm start        # serves http://localhost:3000
npm test         # runs the test suite
```

That is the whole setup. No `npm install`, no database server, no `.env` file. The database is a file called `data.sqlite` created on first start.

## What it does

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/health` | Says whether the service is up |
| GET | `/applications` | Lists applications, newest first. `?status=offer&limit=20&offset=0` |
| POST | `/applications` | Records a new application |
| GET | `/applications/:id` | One application, plus its full status history |
| PATCH | `/applications/:id` | Changes fields, including the status |
| DELETE | `/applications/:id` | Removes it |
| GET | `/stats` | Counts by status, applications per week, interview and offer rates |

Try it:

```bash
curl -X POST http://localhost:3000/applications \
  -H 'content-type: application/json' \
  -d '{"company":"OpenTrain","role":"Junior Software Engineer","applied_on":"2026-12-01","source":"company site"}'

curl http://localhost:3000/applications
curl http://localhost:3000/stats
```

A status change is stored twice on purpose: the current status on the application row, and a new row in `status_changes` with the old and new value. That is how the timeline on `GET /applications/:id` is built, and it is why the two writes happen inside one transaction.

## What each part demonstrates

**SQL and schema design** (`migrations/`, `src/routes/stats.js`)
Two tables with a foreign key and `ON DELETE CASCADE`, a `CHECK` constraint that only allows five status values, indexes on the columns that get filtered, and aggregation written in SQL rather than in JavaScript: `GROUP BY status`, a weekly `GROUP BY` with `strftime`, and rate calculations built from `count(CASE WHEN ...)`.

**Migrations** (`src/db.js`, `scripts/migrate.js`)
Numbered `.sql` files applied in order, each inside a transaction and recorded in a `schema_migrations` table, so running them again does nothing. `npm run migrate` applies them to an existing database; the server also runs them on start.

**Input validation** (`src/validate.js`)
Every field is checked before it reaches SQL: required text, length limits, an allowed status list, real calendar dates (rejecting `2026-02-31`), `http`/`https`-only URLs, and pagination bounds. Errors come back as `400` with the offending field named. The database `CHECK` constraint is a second line of defence.

**Tests** (`test/`, 37 tests)
`node:test`, the runner built into Node, against a real HTTP server on a random port with a fresh in-memory database. The suite covers the happy paths, each validation failure, 404 and 405 handling, pagination, the status history, the foreign-key cascade, the stats maths, and the migrations running twice safely.

**CI** (`.github/workflows/ci.yml`)
GitHub Actions runs the suite on Node 22 and 24, syntax-checks every file, then starts the real server and calls `/health`, `POST /applications` and `/stats` with `curl`, so a broken server cannot pass on unit tests alone.

## Layout

```
src/server.js          starts the HTTP server, runs migrations
src/app.js             routing, JSON body parsing, error responses
src/validate.js        validation for every input
src/routes/            handlers: applications and stats
src/db.js              opens SQLite, applies migrations
migrations/*.sql       the schema, one numbered file per change
test/                  test suite
scripts/migrate.js     applies migrations from the command line
```

## Design notes

- **No dependencies.** Node 22 ships an HTTP server and a SQLite driver, so the whole service is the standard library. Nothing to install, nothing to audit, tests start in under a second. The trade-off: a real project with more endpoints would want a framework for routing and middleware.
- **No credentials anywhere.** The database is a local file, there are no API keys, and the only configuration is two environment variables: `PORT` and `DB_PATH`.
- **SQL is parameterised everywhere.** Every query uses `?` placeholders; no value is ever pasted into a query string.

## License

MIT
