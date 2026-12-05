#!/bin/sh
set -eu

if [ "$(id -u)" -ne 0 ]; then
  exec /usr/local/bin/docker-entrypoint.sh "$@"
fi

# The mount is present only at runtime. Repair it before starting the app.
if [ "$#" -ge 2 ] && [ "$1" = node ] && [ "$2" = server.mjs ] &&
   [ "${ECHOLY_DATA:-}" = /var/lib/echoly/state.json ] &&
   [ "${ECHOLY_INIT_DATA_PERMISSIONS:-true}" = true ]; then
  if ! setpriv --reuid=1000 --regid=1000 --clear-groups --no-new-privs \
      node /app/scripts/prepare-data.mjs --check-quiet; then
    printf '%s\n' '[Echoly 数据目录] 正在尝试修复挂载目录的写入权限。'
    node /app/scripts/prepare-data.mjs --repair
    setpriv --reuid=1000 --regid=1000 --clear-groups --no-new-privs \
      node /app/scripts/prepare-data.mjs --check
  fi
fi

export HOME=/home/node
exec setpriv --reuid=1000 --regid=1000 --clear-groups --no-new-privs \
  /usr/local/bin/docker-entrypoint.sh "$@"
