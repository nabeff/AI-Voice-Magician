#!/usr/bin/env bash
# Deletes the local kind cluster named magician, with its database volume.
set -euo pipefail

CLUSTER=magician

if ! command -v kind >/dev/null 2>&1; then
  echo "k8s:down needs kind on the PATH (brew install kind)." >&2
  exit 1
fi

if grep -qx "$CLUSTER" <<<"$(kind get clusters)"; then
  kind delete cluster --name "$CLUSTER"
else
  echo "No kind cluster named $CLUSTER."
fi
