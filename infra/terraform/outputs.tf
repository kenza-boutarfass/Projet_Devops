output "application_url" {
  description = "Local URL of the frontend application."
  value       = "http://localhost:${var.frontend_port}"
}

output "api_healthcheck_url" {
  description = "Local URL of the backend API healthcheck."
  value       = "http://localhost:${var.backend_port}/api/health"
}

output "grafana_dashboard_url" {
  description = "Local URL of the provisioned Grafana dashboard."
  value       = "http://localhost:${var.grafana_port}/d/take-over-golden-signals"
}
