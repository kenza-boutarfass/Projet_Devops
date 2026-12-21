# Ansible deployment

Terraform provisions the local Docker resources; this playbook configures a
separate Debian/Ubuntu host, installs Docker Engine and Compose, copies only the
stack build inputs, writes a root-only `.env` file, deploys the existing Compose
stack, and waits for `/api/health`.

The target needs SSH access with a user that can become root. Copy
`inventory.ini.example` to the ignored `inventory.ini`, then replace the
documentation-only address and SSH user. Do not commit the real inventory or
SSH credentials.

Install the pinned collection on the Ansible controller:

```sh
ansible-galaxy collection install -r infra/ansible/requirements.yml
```

Provide the deployment URL and secrets through the controller environment.
Secrets must use only letters, digits, `_`, or `-`; they are not stored in the
inventory or repository. The playbook writes them to the target's `.env` with
mode `0600`.

```sh
export APP_PUBLIC_URL="https://app.example.org"
export POSTGRES_PASSWORD="<at least 16 characters>"
export JWT_SECRET="<at least 32 characters>"
export GRAFANA_ADMIN_PASSWORD="<at least 12 characters>"
ansible-playbook -i infra/ansible/inventory.ini infra/ansible/playbook.yml
```

The Compose stack exposes the frontend on port `8080`; backend, Prometheus, and
Grafana host ports are bound to loopback. Use a separate Linux host from any
active deployment because the Compose file uses fixed container names and
overlapping host ports.
