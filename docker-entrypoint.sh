#!/bin/sh
set -eu

# A mounted volume can arrive owned by root (Render, Railway, Docker named
# volumes, VPS bind mounts). Fix ownership once, then drop privileges.
DATA_DIR="${DATA_DIR:-/data}"
mkdir -p "$DATA_DIR"
chown -R node:node "$DATA_DIR"

exec su-exec node "$@"
