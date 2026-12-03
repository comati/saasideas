#!/usr/bin/env bash
#
# Atomic deploy for saasideas.space.
# Run on the server as the `deploy` user:  /srv/saasideas/build.sh
#
# Every run produces a new release directory and flips the `current` symlink,
# so a failed build never takes the site down.

set -euo pipefail

APP_DIR=/srv/saasideas/app
RELEASES_DIR=/srv/saasideas/releases
CURRENT_LINK=/srv/saasideas/current
BRANCH="${BRANCH:-main}"
KEEP=5
LOCK=/tmp/saasideas-build.lock

# Serialise builds: a burst of Directus edits must not start ten builds.
exec 9>"$LOCK"
if ! flock -n 9; then
  echo "[deploy] another build is running, exiting"
  exit 0
fi

RELEASE="$RELEASES_DIR/$(date -u +%Y%m%d-%H%M%S)"

echo "[deploy] fetching $BRANCH"
git -C "$APP_DIR" fetch --all --prune --quiet
git -C "$APP_DIR" reset --hard "origin/$BRANCH" --quiet

echo "[deploy] installing dependencies"
cd "$APP_DIR"
pnpm install --frozen-lockfile --silent

echo "[deploy] building"
set -a; [ -f "$APP_DIR/.env" ] && . "$APP_DIR/.env"; set +a
pnpm build

echo "[deploy] publishing $RELEASE"
mkdir -p "$RELEASE"
cp -r "$APP_DIR/dist" "$RELEASE/dist"
cp "$APP_DIR/package.json" "$RELEASE/package.json"
# The standalone server may resolve a few externalised deps at runtime.
ln -sfn "$APP_DIR/node_modules" "$RELEASE/node_modules"

ln -sfn "$RELEASE" "$CURRENT_LINK"

# The very first run happens before the unit exists, so this must not be fatal.
if systemctl list-unit-files saasideas.service >/dev/null 2>&1; then
  sudo -n systemctl restart saasideas \
    || echo "[deploy] warning: could not restart saasideas (check sudoers)"
fi

echo "[deploy] pruning old releases"
ls -1dt "$RELEASES_DIR"/* | tail -n +$((KEEP + 1)) | xargs -r rm -rf

echo "[deploy] done → $RELEASE"
