locals {
  project_id = var.create_project ? google_project.this[0].project_id : var.project_id
  enabled_apis = toset([
    "run.googleapis.com",
    "cloudbuild.googleapis.com",
    "artifactregistry.googleapis.com",
    "aiplatform.googleapis.com",
  ])
}

resource "google_project" "this" {
  count           = var.create_project ? 1 : 0
  name            = var.project_id
  project_id      = var.project_id
  billing_account = var.billing_account
  org_id          = var.org_id
  folder_id       = var.folder_id
}

resource "google_project_service" "apis" {
  for_each           = local.enabled_apis
  project            = local.project_id
  service            = each.value
  disable_on_destroy = false
}

resource "google_artifact_registry_repository" "repo" {
  project       = local.project_id
  location      = var.region
  repository_id = var.artifact_repo_id
  description   = "Imágenes Docker de LeadTime (API y Web)"
  format        = "DOCKER"

  depends_on = [google_project_service.apis]
}

resource "google_service_account" "runner" {
  project      = local.project_id
  account_id   = "leadtime-runner"
  display_name = "LeadTime Cloud Run Runner"

  depends_on = [google_project_service.apis]
}

resource "google_project_iam_member" "runner_aiplatform" {
  project = local.project_id
  role    = "roles/aiplatform.user"
  member  = "serviceAccount:${google_service_account.runner.email}"
}

resource "google_cloud_run_v2_service" "api" {
  project  = local.project_id
  name     = "leadtime-api"
  location = var.region
  ingress  = "INGRESS_TRAFFIC_ALL"

  template {
    service_account = google_service_account.runner.email

    containers {
      image = var.api_image

      ports {
        container_port = 8080
      }

      env {
        name  = "LEADTIME_PROVIDER"
        value = "vertex"
      }
      env {
        name  = "GOOGLE_CLOUD_PROJECT"
        value = local.project_id
      }
      env {
        name  = "GOOGLE_CLOUD_LOCATION"
        value = var.vertex_location
      }
      env {
        name  = "VERTEX_MODEL"
        value = var.vertex_model
      }
      env {
        name  = "LEADTIME_DOUBLE_VALIDATE"
        value = var.double_validate
      }
      env {
        name  = "CORS_ORIGINS"
        value = var.cors_origins
      }
    }
  }

  depends_on = [
    google_project_service.apis,
    google_project_iam_member.runner_aiplatform,
  ]
}

resource "google_cloud_run_v2_service_iam_member" "api_public" {
  project  = local.project_id
  location = var.region
  name     = google_cloud_run_v2_service.api.name
  role     = "roles/run.invoker"
  member   = "allUsers"
}

resource "google_cloud_run_v2_service" "web" {
  project  = local.project_id
  name     = "leadtime-web"
  location = var.region
  ingress  = "INGRESS_TRAFFIC_ALL"

  template {
    containers {
      image = var.web_image

      ports {
        container_port = 3000
      }

      env {
        name  = "NEXT_PUBLIC_API_URL"
        value = google_cloud_run_v2_service.api.uri
      }
    }
  }

  depends_on = [google_project_service.apis]
}

resource "google_cloud_run_v2_service_iam_member" "web_public" {
  project  = local.project_id
  location = var.region
  name     = google_cloud_run_v2_service.web.name
  role     = "roles/run.invoker"
  member   = "allUsers"
}
