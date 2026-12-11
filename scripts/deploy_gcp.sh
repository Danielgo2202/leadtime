#!/usr/bin/env bash
set -euo pipefail

# Despliegue idempotente de LeadTime (Vertex AI + Cloud Run) en un proyecto GCP nuevo o existente.
# Uso:
#   ./scripts/deploy_gcp.sh [PROJECT_ID]
# Variables opcionales:
#   BILLING_ACCOUNT (default: 01110F-49B9DB-7F808C)
#   REGION          (default: us-central1; región de Cloud Run)
#   VERTEX_LOCATION (default: global; los modelos Gemini 3.x solo existen en global)
#   VERTEX_MODEL    (default: gemini-3.5-flash-lite)
#   DOUBLE_VALIDATE (default: critical)

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

# PROJECT_ID estable entre ejecuciones (idempotencia): argumento > GOOGLE_CLOUD_PROJECT > archivo
# .gcp_project_id (gitignored) > nuevo id generado, que se guarda en ese archivo.
ID_FILE="${REPO_ROOT}/.gcp_project_id"
if [[ -n "${1:-}" ]]; then
  PROJECT_ID="$1"
elif [[ -n "${GOOGLE_CLOUD_PROJECT:-}" ]]; then
  PROJECT_ID="${GOOGLE_CLOUD_PROJECT}"
elif [[ -s "${ID_FILE}" ]]; then
  PROJECT_ID="$(cat "${ID_FILE}")"
else
  PROJECT_ID="leadtime-copilot-$(date +%s | tail -c 7)"
fi
echo "${PROJECT_ID}" >"${ID_FILE}"
BILLING_ACCOUNT="${BILLING_ACCOUNT:-01110F-49B9DB-7F808C}"
REGION="${REGION:-us-central1}"
REPO="${ARTIFACT_REPO:-leadtime-repo}"
SA_NAME="${SERVICE_ACCOUNT:-leadtime-runner}"
VERTEX_MODEL="${VERTEX_MODEL:-gemini-3.5-flash-lite}"
VERTEX_LOCATION="${VERTEX_LOCATION:-global}"
DOUBLE_VALIDATE="${DOUBLE_VALIDATE:-critical}"

SA_EMAIL="${SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"
REGISTRY="${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}"
API_IMAGE="${REGISTRY}/leadtime-api:latest"
WEB_IMAGE="${REGISTRY}/leadtime-web:latest"

echo "==> Proyecto: ${PROJECT_ID} | Región: ${REGION} | Facturación: ${BILLING_ACCOUNT}"

# 1. Crear proyecto si no existe y vincular facturación
if ! gcloud projects describe "${PROJECT_ID}" >/dev/null 2>&1; then
  echo "==> Creando proyecto ${PROJECT_ID}..."
  gcloud projects create "${PROJECT_ID}" --name="LeadTime Copilot"
else
  echo "==> Proyecto ${PROJECT_ID} ya existe."
fi

gcloud billing projects link "${PROJECT_ID}" --billing-account="${BILLING_ACCOUNT}"
gcloud config set project "${PROJECT_ID}"

# 2. Habilitar APIs necesarias
echo "==> Habilitando APIs (run, cloudbuild, artifactregistry, aiplatform)..."
gcloud services enable \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  artifactregistry.googleapis.com \
  aiplatform.googleapis.com \
  --project="${PROJECT_ID}"

# 3. Artifact Registry
if ! gcloud artifacts repositories describe "${REPO}" --location="${REGION}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  echo "==> Creando repositorio Artifact Registry ${REPO}..."
  gcloud artifacts repositories create "${REPO}" \
    --repository-format=docker \
    --location="${REGION}" \
    --description="LeadTime Docker images" \
    --project="${PROJECT_ID}"
else
  echo "==> Repositorio ${REPO} ya existe."
fi

# 4. Service Account + rol Vertex AI
if ! gcloud iam service-accounts describe "${SA_EMAIL}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  echo "==> Creando Service Account ${SA_EMAIL}..."
  gcloud iam service-accounts create "${SA_NAME}" \
    --display-name="LeadTime Cloud Run Runner" \
    --project="${PROJECT_ID}"
  sleep 15  # propagación de IAM
fi

gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
  --member="serviceAccount:${SA_EMAIL}" \
  --role="roles/aiplatform.user" \
  --quiet >/dev/null

# Permisos de la SA de build (Compute por defecto) para Cloud Build en proyectos nuevos
PROJECT_NUMBER="$(gcloud projects describe "${PROJECT_ID}" --format='value(projectNumber)')"
BUILD_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"
for role in roles/cloudbuild.builds.builder roles/artifactregistry.writer roles/storage.objectViewer roles/logging.logWriter; do
  gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
    --member="serviceAccount:${BUILD_SA}" --role="${role}" --quiet >/dev/null
done

# 5. Build y deploy de leadtime-api
echo "==> Construyendo imagen ${API_IMAGE}..."
TMP_API_CB="$(mktemp)"
TMP_WEB_CB="$(mktemp)"
trap 'rm -f "${TMP_API_CB}" "${TMP_WEB_CB}"' EXIT
cat >"${TMP_API_CB}" <<EOF
steps:
  - name: "gcr.io/cloud-builders/docker"
    args: ["build", "-f", "backend/Dockerfile", "-t", "${API_IMAGE}", "."]
images: ["${API_IMAGE}"]
EOF

gcloud builds submit "${REPO_ROOT}" \
  --config="${TMP_API_CB}" \
  --project="${PROJECT_ID}"

echo "==> Desplegando leadtime-api en Cloud Run..."
gcloud run deploy leadtime-api \
  --image="${API_IMAGE}" \
  --region="${REGION}" \
  --platform=managed \
  --service-account="${SA_EMAIL}" \
  --allow-unauthenticated \
  --port=8080 \
  --update-env-vars="^|^LEADTIME_PROVIDER=vertex|GOOGLE_CLOUD_PROJECT=${PROJECT_ID}|GOOGLE_CLOUD_LOCATION=${VERTEX_LOCATION}|VERTEX_MODEL=${VERTEX_MODEL}|LEADTIME_DOUBLE_VALIDATE=${DOUBLE_VALIDATE}" \
  --project="${PROJECT_ID}"

API_URL="$(gcloud run services describe leadtime-api --region="${REGION}" --project="${PROJECT_ID}" --format='value(status.url)')"
echo "==> leadtime-api URL: ${API_URL}"

# 6. Build y deploy de leadtime-web (si existe frontend/Dockerfile)
if [[ -f "${REPO_ROOT}/frontend/Dockerfile" ]]; then
  echo "==> Construyendo imagen ${WEB_IMAGE} con NEXT_PUBLIC_API_URL=${API_URL}..."
  cat >"${TMP_WEB_CB}" <<EOF
steps:
  - name: "gcr.io/cloud-builders/docker"
    args: ["build", "--build-arg", "NEXT_PUBLIC_API_URL=${API_URL}", "-f", "frontend/Dockerfile", "-t", "${WEB_IMAGE}", "frontend"]
images: ["${WEB_IMAGE}"]
EOF
  gcloud builds submit "${REPO_ROOT}" \
    --config="${TMP_WEB_CB}" \
    --project="${PROJECT_ID}"

  echo "==> Desplegando leadtime-web en Cloud Run..."
  gcloud run deploy leadtime-web \
    --image="${WEB_IMAGE}" \
    --region="${REGION}" \
    --platform=managed \
    --allow-unauthenticated \
    --port=3000 \
    --project="${PROJECT_ID}"

  WEB_URL="$(gcloud run services describe leadtime-web --region="${REGION}" --project="${PROJECT_ID}" --format='value(status.url)')"
  echo "==> Actualizando CORS_ORIGINS en leadtime-api para ${WEB_URL}..."
  gcloud run services update leadtime-api \
    --region="${REGION}" \
    --project="${PROJECT_ID}" \
    --update-env-vars="^|^CORS_ORIGINS=${WEB_URL},https://leadtime-web-${PROJECT_NUMBER}.${REGION}.run.app,http://localhost:3000,http://127.0.0.1:3000"
  echo "==> leadtime-web URL: ${WEB_URL}"
else
  echo "==> AVISO: frontend/Dockerfile no encontrado todavía; se omite leadtime-web."
fi

echo "==> Despliegue completado. Verifica con:"
echo "    curl -s ${API_URL}/api/health | jq"
