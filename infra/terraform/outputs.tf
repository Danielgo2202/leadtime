output "project_id" {
  description = "ID del proyecto GCP aprovisionado."
  value       = local.project_id
}

output "artifact_registry_url" {
  description = "URL base del repositorio Docker en Artifact Registry."
  value       = "${var.region}-docker.pkg.dev/${local.project_id}/${google_artifact_registry_repository.repo.repository_id}"
}

output "service_account_email" {
  description = "Service Account de ejecución para leadtime-api."
  value       = google_service_account.runner.email
}

output "api_url" {
  description = "URL pública de Cloud Run para leadtime-api."
  value       = google_cloud_run_v2_service.api.uri
}

output "web_url" {
  description = "URL pública de Cloud Run para leadtime-web."
  value       = google_cloud_run_v2_service.web.uri
}
