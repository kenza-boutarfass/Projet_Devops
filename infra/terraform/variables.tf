variable "project_name" {
  description = "Prefix used for Docker resources created by Terraform."
  type        = string
  default     = "take-over"

  validation {
    condition     = can(regex("^[a-z0-9][a-z0-9-]*$", var.project_name))
    error_message = "project_name must contain only lowercase letters, digits, and hyphens."
  }
}

variable "environment" {
  description = "Deployment environment, used to isolate Docker resource names."
  type        = string
  default     = "dev"

  validation {
    condition     = contains(["dev", "staging"], var.environment)
    error_message = "environment must be either dev or staging."
  }
}

variable "frontend_port" {
  description = "Host port for the frontend."
  type        = number
  default     = 8080

  validation {
    condition     = var.frontend_port >= 1 && var.frontend_port <= 65535
    error_message = "frontend_port must be between 1 and 65535."
  }
}

variable "backend_port" {
  description = "Host port for the backend API."
  type        = number
  default     = 5000

  validation {
    condition     = var.backend_port >= 1 && var.backend_port <= 65535
    error_message = "backend_port must be between 1 and 65535."
  }
}

variable "prometheus_port" {
  description = "Host port for Prometheus."
  type        = number
  default     = 9090

  validation {
    condition     = var.prometheus_port >= 1 && var.prometheus_port <= 65535
    error_message = "prometheus_port must be between 1 and 65535."
  }
}

variable "grafana_port" {
  description = "Host port for Grafana."
  type        = number
  default     = 3000

  validation {
    condition     = var.grafana_port >= 1 && var.grafana_port <= 65535
    error_message = "grafana_port must be between 1 and 65535."
  }
}

variable "postgres_user" {
  description = "PostgreSQL application user."
  type        = string
  default     = "postgres"
}

variable "postgres_database" {
  description = "PostgreSQL application database."
  type        = string
  default     = "take_over_work"
}

variable "postgres_password" {
  description = "PostgreSQL password; provide it through TF_VAR_postgres_password."
  type        = string
  sensitive   = true

  validation {
    condition     = can(regex("^[A-Za-z0-9_-]{16,}$", var.postgres_password))
    error_message = "postgres_password must be at least 16 characters and use only letters, digits, underscores, or hyphens."
  }
}

variable "jwt_secret" {
  description = "Backend signing secret; provide it through TF_VAR_jwt_secret."
  type        = string
  sensitive   = true

  validation {
    condition     = length(var.jwt_secret) >= 32
    error_message = "jwt_secret must be at least 32 characters."
  }
}

variable "grafana_admin_user" {
  description = "Grafana administrator username."
  type        = string
  default     = "admin"
}

variable "grafana_admin_password" {
  description = "Grafana administrator password; provide it through TF_VAR_grafana_admin_password."
  type        = string
  sensitive   = true

  validation {
    condition     = length(var.grafana_admin_password) >= 12
    error_message = "grafana_admin_password must be at least 12 characters."
  }
}

variable "postgres_image_tag" {
  description = "PostgreSQL Docker image tag."
  type        = string
  default     = "16-alpine"
}

variable "backend_image_tag" {
  description = "Locally built backend image tag."
  type        = string
  default     = "local"
}

variable "frontend_image_tag" {
  description = "Locally built frontend image tag."
  type        = string
  default     = "local"
}

variable "prometheus_image_tag" {
  description = "Prometheus Docker image tag."
  type        = string
  default     = "v2.55.1"
}

variable "grafana_image_tag" {
  description = "Grafana Docker image tag."
  type        = string
  default     = "11.3.1"
}
