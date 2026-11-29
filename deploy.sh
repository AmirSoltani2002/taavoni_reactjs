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
      docker compose up -d --remove-orphans --no-build --pull never --wait --wait-timeout 300 ${DEPLOY_SERVICE}"
}

if ! deploy; then
  if [ -n "${previous_image_id}" ]; then
    docker image tag "${previous_image_id}" "${latest_image}"
    deploy || echo "Rollback deployment failed" >&2
  fi
  exit 1
fi

if [ -n "${previous_image_id}" ] && [ "${previous_image_id}" != "${candidate_image_id}" ]; then
  docker image rm "${previous_image_id}" >/dev/null 2>&1 ||
    echo "Previous image is still in use; keeping it for now" >&2
fi
