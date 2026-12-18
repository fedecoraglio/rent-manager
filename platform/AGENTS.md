# Platform and image workflows

[platform/kubernetes](kubernetes/) is the Kustomize source.
[The Argo CD Application](argocd/rent-manager.yaml) watches `master`,
syncs to `rent-manager` in the in-cluster destination, and enables pruning
and self-healing. Make declarative changes in Git; do not treat ad hoc live
edits as durable configuration.

## Topology and configuration

- `kubernetes/ingress.yaml` routes `/v1` to Go and `/` to Angular. AI is
  a ClusterIP service without a public ingress. Preserve the AI ingress
  NetworkPolicy permitting backend pods and verify that the cluster's
  network provider enforces it. Match upload limits and timeouts to Go and AI.
- App Deployments and internal Services live in component directories;
  MySQL, PostgreSQL and Ollama use StatefulSets with persistent storage.
  Preserve PVCs, selectors, probes, initialization, and filesystem
  permissions. Check the [AI runbook](kubernetes/ai/README.md) before
  changing storage, models, startup or dependencies.
- Put nonsecret runtime values in ConfigMaps; supply required Kubernetes
  Secrets separately. Use the checked-in `secret.example.yaml` files where
  present and inspect consuming `secretRef` / `secretKeyRef` fields for
  required keys. Do not add real Secrets to Kustomize or print their contents.

## Build, validate and deploy

- [GitHub Actions](../.github/workflows/) build and push separate GHCR
  images after path-filtered pushes to `master`; AI also supports manual
  dispatch. All publish `:master`; AI also publishes a commit-SHA tag.
  These workflows are image publishers, not PR test gates.
- From the root, render with `kubectl kustomize platform/kubernetes` and
  inspect routing, resource names, refs and image tags. For authorized
  cluster checks, verify `kubectl config current-context`, then use
  `kubectl -n rent-manager get ingress,networkpolicy,pods,pvc` and
  `kubectl -n rent-manager rollout status deployment/ai --timeout=1800s`;
  inspect probe events and logs for failures without exposing secrets.
- A successful push of a mutable tag does not restart an existing pod or
  verify which image is serving. Check actual rollout and image IDs when
  deployment is in scope. Use the runbook for restarts; preserve data when
  troubleshooting and do not delete PVCs as a reset.
