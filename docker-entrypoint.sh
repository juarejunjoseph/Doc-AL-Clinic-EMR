#!/bin/sh
set -e

mkdir -p "${UPLOAD_DIR:-/app/data/uploads}"

if [ -n "${SQL_HOST:-}" ]; then
  SQL_PORT_VALUE="${SQL_PORT:-5432}"
  echo "Waiting for PostgreSQL at ${SQL_HOST}:${SQL_PORT_VALUE}..."
  node -e '
    const net = require("node:net");
    const host = process.env.SQL_HOST;
    const port = Number(process.env.SQL_PORT || 5432);
    const deadline = Date.now() + 45000;
    function tryConnect() {
      const sock = net.createConnection({ host, port });
      sock.once("connect", () => { sock.end(); process.exit(0); });
      sock.once("error", () => {
        sock.destroy();
        if (Date.now() >= deadline) {
          console.error("Timed out waiting for PostgreSQL.");
          process.exit(1);
        }
        setTimeout(tryConnect, 1000);
      });
    }
    tryConnect();
  '

  if [ "${AUTO_DB_PUSH:-true}" = "true" ] && [ -n "${SQL_ADMIN_USER:-}" ] && [ -n "${SQL_ADMIN_PASSWORD:-}" ]; then
    echo "Syncing PostgreSQL schema via Drizzle..."
    ./node_modules/.bin/drizzle-kit push --config=src/db/drizzle.config.ts --force
  fi
fi

exec "$@"
