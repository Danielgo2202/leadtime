variable "project_id" {
  description = "ID del proyecto GCP (nuevo si create_project=true, existente si false)."
  type        = string
}

variable "create_project" {
  description = "Si es true, Terraform crea el proyecto GCP y vincula la cuenta de facturación."
  type        = bool
  default     = true
}

variable "billing_account" {
  description = "ID de la cuenta de facturación de GCP."
  type        = string
  default     = "01110F-49B9DB-7F808C"
}

variable "org_id" {
  description = "ID de organización GCP (opcional si el proyecto se crea sin org)."
  type        = string
  default     = null
}

variable "folder_id" {
  description = "ID de carpeta GCP (opcional)."
  type        = string
  default     = null
}

variable "region" {
  description = "Región de GCP para Artifact Registry, Cloud Run y Vertex AI."
  type        = string
  default     = "us-central1"
}

variable "artifact_repo_id" {
  description = "Nombre del repositorio Docker en Artifact Registry."
  type        = string
  default     = "leadtime-repo"
}

variable "vertex_model" {
  description = "Modelo de Vertex AI por defecto."
  type        = string
  default     = "gemini-3.5-flash-lite"
}

variable "double_validate" {
  description = "Modo de doble validación IA: off | critical | all."
  type        = string
  default     = "critical"
}

variable "cors_origins" {
  description = "Orígenes CORS permitidos (separados por coma) para leadtime-api."
  type        = string
  default     = "http://localhost:3000,http://127.0.0.1:3000"
}

variable "api_image" {
  description = "Imagen Docker ya publicada para leadtime-api (por defecto placeholder inicial)."
  type        = string
  default     = "us-docker.pkg.dev/cloudrun/container/hello"
}

variable "web_image" {
  description = "Imagen Docker ya publicada para leadtime-web (por defecto placeholder inicial)."
  type        = string
  default     = "us-docker.pkg.dev/cloudrun/container/hello"
}

variable "vertex_location" {
  description = "Ubicación de Vertex AI (los modelos Gemini 3.x solo existen en global)"
  type        = string
  default     = "global"
}
