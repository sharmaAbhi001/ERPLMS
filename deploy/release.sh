#!/bin/sh
# Puts one version on this server. GitHub Actions runs it through SSM:
#   release.sh <image registry> <commit>
# If the new version does not become healthy, the one before it is started again.
# The output is shown in GitHub, which is public: never print .env or container logs here.
set -eu
REGISTRY=$1
COMMIT=$2
cd "${ERPLMS_DIR:-/opt/erplms}"

set_env() { sed -i "s|^$1=.*|$1=$2|" deploy/.env; }
get_env() { sed -n "s|^$1=||p" deploy/.env; }
compose() { docker compose --project-directory deploy -f deploy/compose.yml "$@"; }
start() { compose up -d --no-build --remove-orphans --wait --wait-timeout "${RELEASE_WAIT:-300}" > /dev/null 2>&1; }
backups_on() { [ "$(get_env COMPOSE_PROFILES)" = backup ]; }

for name in IMAGE_PREFIX IMAGE_TAG; do
  grep -q "^$name=" deploy/.env || echo "$name=" >> deploy/.env
done
old_commit=$(git rev-parse HEAD)
old_prefix=$(get_env IMAGE_PREFIX)
old_tag=$(get_env IMAGE_TAG)

region=$(echo "$REGISTRY" | cut -d. -f4)
aws ecr get-login-password --region "$region" | docker login --username AWS --password-stdin "$REGISTRY" > /dev/null 2>&1

# Download first: the present version keeps running until everything is here.
docker pull -q "$REGISTRY/erplms-web:$COMMIT" > /dev/null
docker pull -q "$REGISTRY/erplms-api:$COMMIT" > /dev/null

if backups_on && [ -n "$(compose ps -q backup 2>/dev/null)" ]; then
  compose exec -T backup backup now > /dev/null
  echo "Backup made"
fi

git checkout -q --detach "$COMMIT"
set_env IMAGE_PREFIX "$REGISTRY/erplms-"
set_env IMAGE_TAG "$COMMIT"
if backups_on; then compose build -q backup; fi

if start; then
  echo "Version $COMMIT is running"
  docker image prune -af --filter "until=72h" > /dev/null
  exit 0
fi

echo "Version $COMMIT did not become healthy. See: docker compose logs api" >&2
if [ -z "$old_tag" ]; then
  echo "There is no earlier version to go back to" >&2
  exit 1
fi
git checkout -q --detach "$old_commit"
set_env IMAGE_PREFIX "$old_prefix"
set_env IMAGE_TAG "$old_tag"
if start; then echo "Went back to $old_tag" >&2; else echo "The earlier version did not start either" >&2; fi
exit 1
