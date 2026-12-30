#!/bin/sh
# Makes the settings file for a new server, with fresh random secrets.
#   ./new-env.sh school.example.com you@example.com
set -eu
cd "$(dirname "$0")"
if [ $# -ne 2 ]; then echo "Use: ./new-env.sh <web address> <your email>" >&2; exit 1; fi
if [ -e .env ]; then echo ".env is already here. It was left as it is." >&2; exit 1; fi
secret() { od -An -N"$1" -tx1 /dev/urandom | tr -d ' \n'; }
umask 077
sed -e "s|^SITE_ADDRESS=.*|SITE_ADDRESS=https://$1|" \
    -e "s|^SUPER_ADMIN_EMAIL=.*|SUPER_ADMIN_EMAIL=$2|" \
    -e "s|^SUPER_ADMIN_PASSWORD=.*|SUPER_ADMIN_PASSWORD=$(secret 10)|" \
    -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(secret 24)|" \
    -e "s|^REDIS_PASSWORD=.*|REDIS_PASSWORD=$(secret 24)|" \
    -e "s|^JWT_ACCESS_SECRET=.*|JWT_ACCESS_SECRET=$(secret 32)|" \
    -e "s|^JWT_REFRESH_SECRET=.*|JWT_REFRESH_SECRET=$(secret 32)|" \
    -e "s|^PAYMENT_KEYS_SECRET=.*|PAYMENT_KEYS_SECRET=$(secret 32)|" \
    .env.example > .env
echo "Made deploy/.env. The Super Admin password is inside it, on the line SUPER_ADMIN_PASSWORD."
echo "Keep a copy of the file somewhere safe, away from this server."
