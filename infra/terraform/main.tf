resource "docker_network" "app" {
  name   = "${var.project_name}-${var.environment}-network"
  driver = "bridge"
}

resource "docker_volume" "postgres" {
  name = "${var.project_name}-${var.environment}-postgres-data"
}

resource "docker_image" "backend" {
  name = "${var.project_name}-${var.environment}-backend:${var.backend_image_tag}"

  build {
    context = "${path.module}/../../backend"
  }

  triggers = {
    source_hash = sha1(join("", [
      for file in concat(
        tolist(fileset("${path.module}/../../backend", "Dockerfile")),
        tolist(fileset("${path.module}/../../backend", ".dockerignore")),
        tolist(fileset("${path.module}/../../backend", "package*.json")),
        tolist(fileset("${path.module}/../../backend", "src/**/*"))
      ) : "${file}:${filesha1("${path.module}/../../backend/${file}")}"
    ]))
  }
}

resource "docker_image" "frontend" {
  name = "${var.project_name}-${var.environment}-frontend:${var.frontend_image_tag}"

  build {
    context = "${path.module}/../../frontend"
    build_args = {
      VITE_API_URL = "/api"
    }
  }

  triggers = {
    source_hash = sha1(join("", [
      for file in concat(
        tolist(fileset("${path.module}/../../frontend", "Dockerfile")),
        tolist(fileset("${path.module}/../../frontend", ".dockerignore")),
        tolist(fileset("${path.module}/../../frontend", "nginx.conf")),
        tolist(fileset("${path.module}/../../frontend", "index.html")),
        tolist(fileset("${path.module}/../../frontend", "vite.config.js")),
        tolist(fileset("${path.module}/../../frontend", "package*.json")),
        tolist(fileset("${path.module}/../../frontend", "public/**/*")),
        tolist(fileset("${path.module}/../../frontend", "src/**/*"))
      ) : "${file}:${filesha1("${path.module}/../../frontend/${file}")}"
    ]))
  }
}

resource "docker_image" "postgres" {
  name         = "postgres:${var.postgres_image_tag}"
  keep_locally = true
}

resource "docker_image" "prometheus" {
  name         = "prom/prometheus:${var.prometheus_image_tag}"
  keep_locally = true
}

resource "docker_image" "grafana" {
  name         = "grafana/grafana:${var.grafana_image_tag}"
  keep_locally = true
}

resource "docker_container" "db" {
  name         = "${var.project_name}-${var.environment}-db"
  image        = docker_image.postgres.image_id
  restart      = "unless-stopped"
  wait         = true
  wait_timeout = 120

  healthcheck {
    test         = ["CMD-SHELL", "pg_isready -U $${POSTGRES_USER} -d $${POSTGRES_DB}"]
    interval     = "10s"
    timeout      = "5s"
    retries      = 5
    start_period = "10s"
  }

  env = [
    "POSTGRES_USER=${var.postgres_user}",
    "POSTGRES_PASSWORD=${var.postgres_password}",
    "POSTGRES_DB=${var.postgres_database}",
  ]

  mounts {
    target = "/var/lib/postgresql/data"
    source = docker_volume.postgres.name
    type   = "volume"
  }

  networks_advanced {
    name    = docker_network.app.name
    aliases = ["db"]
  }
}

resource "docker_container" "backend" {
  name         = "${var.project_name}-${var.environment}-backend"
  image        = docker_image.backend.image_id
  restart      = "unless-stopped"
  wait         = true
  wait_timeout = 180

  command = [
    "sh",
    "-c",
    "until node -e 'const { Client } = require(\"pg\"); const client = new Client({ connectionString: process.env.DATABASE_URL }); client.connect().then(() => client.end()).catch(() => process.exit(1))'; do sleep 2; done; node src/db/init.js && exec node src/server.js",
  ]

  env = [
    "PORT=5000",
    "DATABASE_URL=postgresql://${var.postgres_user}:${var.postgres_password}@db:5432/${var.postgres_database}",
    "JWT_SECRET=${var.jwt_secret}",
    "SEED_DEMO=${var.environment == "dev" ? "true" : "false"}",
    "CORS_ORIGINS=http://localhost:${var.frontend_port},http://127.0.0.1:${var.frontend_port}",
  ]

  ports {
    internal = 5000
    external = var.backend_port
    ip       = "127.0.0.1"
  }

  networks_advanced {
    name    = docker_network.app.name
    aliases = ["backend"]
  }

  depends_on = [docker_container.db]
}

resource "docker_container" "frontend" {
  name         = "${var.project_name}-${var.environment}-frontend"
  image        = docker_image.frontend.image_id
  restart      = "unless-stopped"
  wait         = true
  wait_timeout = 120

  ports {
    internal = 8080
    external = var.frontend_port
    ip       = "127.0.0.1"
  }

  networks_advanced {
    name    = docker_network.app.name
    aliases = ["frontend"]
  }

  depends_on = [docker_container.backend]
}

resource "docker_container" "prometheus" {
  name         = "${var.project_name}-${var.environment}-prometheus"
  image        = docker_image.prometheus.image_id
  restart      = "unless-stopped"
  wait         = true
  wait_timeout = 120

  healthcheck {
    test     = ["CMD", "wget", "-qO-", "http://127.0.0.1:9090/-/healthy"]
    interval = "15s"
    timeout  = "5s"
    retries  = 3
  }

  command = [
    "--config.file=/etc/prometheus/prometheus.yml",
    "--storage.tsdb.path=/prometheus",
    "--storage.tsdb.retention.time=15d",
    "--web.enable-lifecycle",
  ]

  mounts {
    target    = "/etc/prometheus/prometheus.yml"
    source    = abspath("${path.module}/../monitoring/prometheus/prometheus.yml")
    type      = "bind"
    read_only = true
  }

  mounts {
    target    = "/etc/alert_rules.yml"
    source    = abspath("${path.module}/../monitoring/prometheus/alert_rules.yml")
    type      = "bind"
    read_only = true
  }

  ports {
    internal = 9090
    external = var.prometheus_port
    ip       = "127.0.0.1"
  }

  networks_advanced {
    name    = docker_network.app.name
    aliases = ["prometheus"]
  }

  depends_on = [docker_container.backend]
}

resource "docker_container" "grafana" {
  name         = "${var.project_name}-${var.environment}-grafana"
  image        = docker_image.grafana.image_id
  restart      = "unless-stopped"
  wait         = true
  wait_timeout = 180

  healthcheck {
    test     = ["CMD", "wget", "-qO-", "http://127.0.0.1:3000/api/health"]
    interval = "15s"
    timeout  = "5s"
    retries  = 5
  }

  env = [
    "GF_SECURITY_ADMIN_USER=${var.grafana_admin_user}",
    "GF_SECURITY_ADMIN_PASSWORD=${var.grafana_admin_password}",
    "GF_USERS_ALLOW_SIGN_UP=false",
    "GF_DASHBOARDS_DEFAULT_HOME_DASHBOARD_PATH=/var/lib/grafana/dashboards/take-over-golden-signals.json",
  ]

  mounts {
    target    = "/etc/grafana/provisioning"
    source    = abspath("${path.module}/../monitoring/grafana/provisioning")
    type      = "bind"
    read_only = true
  }

  mounts {
    target    = "/var/lib/grafana/dashboards"
    source    = abspath("${path.module}/../monitoring/grafana/dashboards")
    type      = "bind"
    read_only = true
  }

  ports {
    internal = 3000
    external = var.grafana_port
    ip       = "127.0.0.1"
  }

  networks_advanced {
    name    = docker_network.app.name
    aliases = ["grafana"]
  }

  depends_on = [docker_container.prometheus]
}
