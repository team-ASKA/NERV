#!/bin/sh
# Runs once, when the database is first created. The app gets a user that owns
# its own database and nothing else: not a superuser, no new databases or roles.
set -e
: "${APP_DB_PASSWORD:?DB_PASSWORD is empty in .env.production}"
psql -v ON_ERROR_STOP=1 -v password="$APP_DB_PASSWORD" --username postgres --dbname postgres <<'SQL'
create role nerv login password :'password' nosuperuser nocreatedb nocreaterole noreplication;
create database nerv owner nerv;
revoke all on database nerv from public;
revoke connect on database postgres from public;
SQL
