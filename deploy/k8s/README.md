# Kubernetes

The whole stack (postgres, api, agent, web) on a local [kind](https://kind.sigs.k8s.io) cluster, using kustomize.

## Run it locally

Needs Docker (Colima works), `kubectl` and `kind` (`brew install kubectl kind`). The cluster runs Kubernetes 1.37 (`kindest/node:v1.37.0`), the same version CI validates the manifests against.

```sh
pnpm k8s:up     # create the kind cluster "magician", build and load the images, apply, wait
pnpm k8s:down   # delete the cluster and its database volume
```

`SKIP_BUILD=1 pnpm k8s:up` reuses images you already built. Running it again on a live cluster restarts api, web and agent, so rebuilt images and a changed Secret reach the pods.

Then forward the two services, each in its own terminal:

```sh
kubectl -n magician port-forward svc/api 4000:4000
kubectl -n magician port-forward svc/web 3000:3000
```

Open http://localhost:3000. The web image has `NEXT_PUBLIC_API_URL=http://localhost:4000` baked in at build time, so the browser expects the api on port 4000. If you forward to other host ports, rebuild the web image with the matching `NEXT_PUBLIC_API_URL` and change `WEB_ORIGIN` in `base/configmap.yaml`.

Check it:

```sh
curl localhost:4000/health          # {"ok":true}
curl -X POST localhost:4000/shows   # 502 until LiveKit keys are set, 201 after
```

## What each file does

| File | What it does |
| --- | --- |
| `base/namespace.yaml` | The `magician` namespace. |
| `base/configmap.yaml` | `magician-config`: `PORT`, `API_URL=http://api:4000` and `WEB_ORIGIN`. Not secret. |
| `base/postgres.yaml` | Postgres 17 StatefulSet with a 1Gi PersistentVolumeClaim and a headless `postgres` Service. |
| `base/api.yaml` | api Deployment and Service on 4000. Init containers wait for postgres and run `prisma migrate deploy` with the api image. Probes on `GET /health`. |
| `base/agent.yaml` | agent Deployment. No Service, it dials out to LiveKit. Probes on its health server (8081). |
| `base/web.yaml` | web Deployment and Service on 3000. Probes on `/`. |
| `base/secret.example.yaml` | The shape of the `magician-env` Secret, empty values. Never applied. |
| `overlays/local/kustomization.yaml` | Tags the images `:local`, never pulls them, sets local only postgres credentials (`postgres-credentials`) and scales the agent to 0. |

Every container runs as a non root user with a read only root filesystem (`/tmp` and the Next cache are emptyDir volumes), no privilege escalation, all capabilities dropped, and CPU and memory requests and limits.

## Secrets and keys

The api, agent and LiveKit keys come from the `magician-env` Secret, created from the repo root `.env` (see `.env.example`). `pnpm k8s:up` does this when `.env` exists. By hand:

```sh
kubectl -n magician create secret generic magician-env --from-env-file=.env \
  --dry-run=client -o yaml | kubectl apply -f -
```

`--from-env-file` keeps quote characters as part of the value, so write `.env` values without quotes (`KEY=value`, not `KEY="value"`).

Never commit a filled Secret. `DATABASE_URL`, `PORT`, `API_URL` and `WEB_ORIGIN` from the manifests win over the same keys in `.env`, so a `.env` written for local development does not break the cluster.

Without the Secret the api still starts: `/health` works, `POST /shows` answers 502 with a log line naming the missing LiveKit variables, and with no `AGENT_SECRET` the agent events endpoint refuses every call (401).

## Start the agent

The local overlay keeps the agent at 0 replicas, because without keys it exits at once. After adding `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `OPENAI_API_KEY`, `ELEVEN_API_KEY` and `AGENT_SECRET` to `.env` (and `ELEVEN_VOICE_ID` if you want a voice other than the default), update the Secret as above, then:

```sh
kubectl -n magician rollout restart deploy/api
kubectl -n magician scale deploy/agent --replicas=1
```

The api restart makes it read the new keys. Running `kubectl apply -k deploy/k8s/overlays/local` again sets the agent back to 0.

## CI

The `Kubernetes manifests` job renders the local overlay with kustomize and validates it with kubeconform in strict mode.
