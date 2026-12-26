#!/usr/bin/env bash
# Runs the whole stack on a local kind cluster named magician.
# Creates the cluster if missing, builds and loads the images, creates the magician-env
# Secret from .env when it exists, applies the local overlay and waits for the rollout.
# On a cluster that already runs the stack it always restarts api, web and agent, because
# the image tags stay :local and env from a Secret is read only when a pod starts.
# SKIP_BUILD=1 reuses images already built.
set -euo pipefail

CLUSTER=magician
NAMESPACE=magician
CONTEXT="kind-$CLUSTER"
# Keep in step with KUBERNETES_VERSION in .github/workflows/ci.yml, which validates against it.
NODE_IMAGE=kindest/node:v1.37.0
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

for tool in docker kind kubectl; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    echo "k8s:up needs $tool on the PATH (brew install $tool for kind or kubectl)." >&2
    exit 1
  fi
done

if grep -qx "$CLUSTER" <<<"$(kind get clusters)"; then
  echo "Using the existing kind cluster $CLUSTER."
else
  kind create cluster --name "$CLUSTER" --image "$NODE_IMAGE" --wait 120s
fi

if [ "${SKIP_BUILD:-0}" != "1" ]; then
  docker build -f apps/api/Dockerfile -t magician-api:local .
  docker build -f apps/agent/Dockerfile -t magician-agent:local .
  # The browser reaches the api through kubectl port-forward on localhost:4000.
  docker build -f apps/web/Dockerfile --build-arg NEXT_PUBLIC_API_URL=http://localhost:4000 -t magician-web:local .
fi

# Our images exist only on this machine. postgres:17 is pulled by the node from Docker Hub.
kind load docker-image --name "$CLUSTER" magician-api:local magician-agent:local magician-web:local

RESTART=0
if kubectl --context "$CONTEXT" -n "$NAMESPACE" get deployment/api >/dev/null 2>&1; then
  RESTART=1
fi

kubectl --context "$CONTEXT" apply -f deploy/k8s/base/namespace.yaml
if [ -f .env ]; then
  kubectl --context "$CONTEXT" -n "$NAMESPACE" create secret generic magician-env \
    --from-env-file=.env --dry-run=client -o yaml | kubectl --context "$CONTEXT" apply -f -
else
  echo "No .env found, so no magician-env Secret. The api starts, shows answer 502 until keys are added."
fi

kubectl --context "$CONTEXT" apply -k deploy/k8s/overlays/local
if [ "$RESTART" = "1" ]; then
  # New pods pick up rebuilt images and the current Secret. The agent at 0 replicas stays at 0.
  kubectl --context "$CONTEXT" -n "$NAMESPACE" rollout restart deployment/api deployment/web deployment/agent
fi
kubectl --context "$CONTEXT" -n "$NAMESPACE" rollout status statefulset/postgres --timeout=180s
kubectl --context "$CONTEXT" -n "$NAMESPACE" rollout status deployment/api --timeout=240s
kubectl --context "$CONTEXT" -n "$NAMESPACE" rollout status deployment/web --timeout=180s
kubectl --context "$CONTEXT" -n "$NAMESPACE" get pods,svc,pvc

cat <<MSG

Ready. In two terminals:
  kubectl --context $CONTEXT -n $NAMESPACE port-forward svc/api 4000:4000
  kubectl --context $CONTEXT -n $NAMESPACE port-forward svc/web 3000:3000
Then open http://localhost:3000. The agent stays at 0 replicas until keys are added, see deploy/k8s/README.md.
MSG
