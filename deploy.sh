#!/usr/bin/env bash
set -Eeuo pipefail

: "${DEPLOY_HOST:?DEPLOY_HOST is required}"
: "${DEPLOY_USER:?DEPLOY_USER is required}"
: "${SSH_KNOWN_HOSTS_FILE:?SSH_KNOWN_HOSTS_FILE is required}"
: "${IMAGE_REPOSITORY:?IMAGE_REPOSITORY is required}"
: "${IMAGE_TAG:?IMAGE_TAG is required}"

DEPLOY_PORT="${DEPLOY_PORT:-22}"
DEPLOY_SERVICE="${DEPLOY_SERVICE:-frontend}"

case "${DEPLOY_SERVICE}" in
  backend | frontend) ;;
  *)
    echo "DEPLOY_SERVICE must be backend or frontend" >&2
    exit 2
    ;;
esac

latest_image="${IMAGE_REPOSITORY}:latest"
candidate_image="${IMAGE_REPOSITORY}:${IMAGE_TAG}"
previous_image_id="$(docker image inspect --format '{{.Id}}' "${latest_image}" 2>/dev/null || true)"

candidate_image_id="$(docker image inspect --format '{{.Id}}' "${candidate_image}")"
docker image tag "${candidate_image}" "${latest_image}"

deploy() {
  local expected_image_id="$1"
  ssh \
    -o BatchMode=yes \
    -o StrictHostKeyChecking=yes \
    -o UserKnownHostsFile="${SSH_KNOWN_HOSTS_FILE}" \
    -p "${DEPLOY_PORT}" \
    "${DEPLOY_USER}@${DEPLOY_HOST}" \
    "cd ~/web && images=\"\$(docker compose config --images ${DEPLOY_SERVICE})\" && \
      { printf '%s' \"\$images\" | grep -Fxq \"${latest_image}\" || \
        printf '%s' \"\$images\" | grep -Fxq \"${IMAGE_REPOSITORY}\" || \
        { echo \"Expected ${latest_image} in Compose images; found: \$images\" >&2; exit 1; }; } && \
      docker compose up -d --remove-orphans --no-build --pull never --wait --wait-timeout 300 ${DEPLOY_SERVICE} && \
      container_id=\"\$(docker compose ps -q ${DEPLOY_SERVICE})\" && \
      running_image_id=\"\$(docker inspect --format '{{.Image}}' \"\$container_id\")\" && \
      if [ \"\$running_image_id\" != \"${expected_image_id}\" ]; then \
        echo \"Recreating ${DEPLOY_SERVICE}: running image \$running_image_id differs from ${expected_image_id}\" >&2; \
        docker compose up -d --no-deps --force-recreate --no-build --pull never --wait --wait-timeout 300 ${DEPLOY_SERVICE} && \
        container_id=\"\$(docker compose ps -q ${DEPLOY_SERVICE})\" && \
        running_image_id=\"\$(docker inspect --format '{{.Image}}' \"\$container_id\")\"; \
      fi && \
      { [ \"\$running_image_id\" = \"${expected_image_id}\" ] || \
        { echo \"${DEPLOY_SERVICE} is still using \$running_image_id; expected ${expected_image_id}\" >&2; exit 1; }; }"
}

if ! deploy "${candidate_image_id}"; then
  if [ -n "${previous_image_id}" ]; then
    docker image tag "${previous_image_id}" "${latest_image}"
    deploy "${previous_image_id}" || echo "Rollback deployment failed" >&2
  fi
  exit 1
fi

if [ -n "${previous_image_id}" ] && [ "${previous_image_id}" != "${candidate_image_id}" ]; then
  docker image rm "${previous_image_id}" >/dev/null 2>&1 ||
    echo "Previous image is still in use; keeping it for now" >&2
fi
