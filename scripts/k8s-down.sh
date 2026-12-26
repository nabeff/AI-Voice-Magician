#!/usr/bin/env bash
# Deletes the local kind cluster named magician, with its database volume.
set -euo pipefail

CLUSTER=magician

if grep -qx "$CLUSTER" <<<"$(kind get clusters)"; then
  kind delete cluster --name "$CLUSTER"
else
  echo "No kind cluster named $CLUSTER."
fi
