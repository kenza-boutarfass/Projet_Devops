# Local Terraform infrastructure

This configuration uses the free Docker provider and builds the backend and
frontend from this repository. Docker Desktop (or another local Docker Engine)
must be running before applying the configuration.

Provide the required secrets through environment variables rather than putting
them in Terraform files:

```powershell
$env:TF_VAR_postgres_password = "<at least 16 letters, digits, _ or ->"
$env:TF_VAR_jwt_secret = "<at least 32 characters>"
$env:TF_VAR_grafana_admin_password = "<at least 12 characters>"
```

Terraform state contains these values even though Terraform marks the variables
as sensitive. Keep the local state private and never commit it.

From this directory, run:

```powershell
terraform init
terraform plan
terraform apply
```

The default `dev` environment publishes the frontend on `8080`, the API on
`5000`, Prometheus on `9090`, and Grafana on `3000`, bound to localhost. Choose
different ports if those are already in use. Set `environment` to `staging` with
`-var="environment=staging"` to use separate Docker resource names and disable
demo data seeding. A repeated `terraform plan` after a successful apply should
report no changes.
