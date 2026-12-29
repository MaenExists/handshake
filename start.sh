#!/usr/bin/env bash
# Same as "handshake-arcade", for running from a clone.
exec node "$(dirname "$(readlink -f "$0")")/bin/handshake.mjs" "$@"
