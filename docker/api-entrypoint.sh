#!/bin/sh
set -e
cd /app

echo "[aidmp] applying database migrations"
npx prisma migrate deploy

if [ "${SEED_DEMO_DATA:-false}" = "true" ]; then
  echo "[aidmp] seeding demo data (only if the database is empty)"
  SEED_IF_EMPTY=true npx tsx prisma/seed.ts
fi

echo "[aidmp] starting API"
exec npx tsx backend/src/server.ts
