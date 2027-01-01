# Kubernetes Deployment (`infra/k8s/`)

Production-grade Kubernetes manifests (Kustomize) for **Take Over My Work**, built to run the signed GHCR container images (`ghcr.io/kenza-boutarfass/projet_devops-backend:v1.0.0` & `projet_devops-frontend:v1.0.0`) with DevSecOps hardening.

## Included Resources

| File | Resource | Purpose |
|---|---|---|
| `namespace.yaml` | `Namespace` | Isolated `take-over-my-work` namespace with `restricted` Pod Security Standard |
| `configmap.yaml` | `ConfigMap` | Non-sensitive runtime configuration (AI endpoint, CORS, port) |
| `secret.example.yaml` | `Secret` (template) | Template for injecting `DATABASE_URL`, `JWT_SECRET`, `AI_API_KEY`, Gmail OAuth2 |
| `backend-deployment.yaml` | `Deployment` (2 replicas) | Non-root Express API with `readOnlyRootFilesystem`, `/api/health` probes & Prometheus annotations |
| `frontend-deployment.yaml` | `Deployment` (2 replicas) | Non-root React/Nginx SPA with `readOnlyRootFilesystem` & zero-downtime `RollingUpdate` |
| `services.yaml` | `Service` (ClusterIP) | Internal service discovery for backend (`:5000`) and frontend (`:80`) |
| `hpa.yaml` | `HorizontalPodAutoscaler` | Auto-scales backend pods from **2 to 6 replicas** at 70% CPU |
| `network-policy.yaml` | `NetworkPolicy` | Least-privilege traffic policy (Ingress only from frontend/ingress-nginx; Egress limited to DNS/HTTPS/PostgreSQL) |
| `ingress.yaml` | `Ingress` | TLS-redirected HTTP routing (`/api` -> backend, `/` -> frontend, 6 MB upload limit for RAG PDFs) |
| `kustomization.yaml` | `Kustomization` | Single-command deployment bundle |

## Quick Deploy (Minikube / Kind / EKS / GKE / AKS)

```bash
# 1. Create namespace and runtime secrets (never commit real secrets)
kubectl apply -f infra/k8s/namespace.yaml
kubectl -n take-over-my-work create secret generic take-over-secrets \
  --from-literal=DATABASE_URL="postgresql://..." \
  --from-literal=JWT_SECRET="$(openssl rand -hex 32)" \
  --from-literal=AI_API_KEY="<YOUR_NVIDIA_API_KEY>"

# 2. Deploy the full stack via Kustomize
kubectl apply -k infra/k8s

# 3. Verify pods, autoscaler, and network policy
kubectl -n take-over-my-work get pods,svc,hpa,networkpolicy
```
