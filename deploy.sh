#!/usr/bin/env bash
set -Eeuo pipefail

: "${DEPLOY_HOST:?DEPLOY_HOST is required}"
: "${DEPLOY_USER:?DEPLOY_USER is required}"
: "${SSH_KNOWN_HOSTS_FILE:?SSH_KNOWN_HOSTS_FILE is required}"
: "${IMAGE_REPOSITORY:?IMAGE_REPOSITORY is required}"
: "${IMAGE_TAG:?IMAGE_TAG is required}"
: "${GIT_COMMIT:?GIT_COMMIT is required}"

DEPLOY_PORT="${DEPLOY_PORT:-22}"
DEPLOY_SERVICE="${DEPLOY_SERVICE:-frontend}"

case "${DEPLOY_SERVICE}" in
  backend | frontend) ;;
  *)
    echo "DEPLOY_SERVICE must be backend or frontend" >&2
    exit 2
    ;;
esac

candidate_image="${IMAGE_REPOSITORY}:${IMAGE_TAG}"
# Image IDs can change across Docker image stores after save/load.
metadata_format='{{ index .Config.Labels "org.opencontainers.image.revision" }}:{{ index .Config.Labels "org.opencontainers.image.version" }}'
expected_metadata="${GIT_COMMIT}:${IMAGE_TAG}"
candidate_metadata="$(docker image inspect --format "${metadata_format}" "${candidate_image}")"
if [ "${candidate_metadata}" != "${expected_metadata}" ]; then
  echo "Built image metadata is ${candidate_metadata}; expected ${expected_metadata}" >&2
  exit 1
fi
ssh_options=(
  -o BatchMode=yes
  -o StrictHostKeyChecking=yes
  -o UserKnownHostsFile="${SSH_KNOWN_HOSTS_FILE}"
  -p "${DEPLOY_PORT}"
  "${DEPLOY_USER}@${DEPLOY_HOST}"
)

# Stream the image into the Docker daemon used by Compose, without a registry or tar file.
docker image save "${candidate_image}" | ssh "${ssh_options[@]}" docker image load

ssh "${ssh_options[@]}" sh -s -- \
  "${IMAGE_REPOSITORY}" "${IMAGE_TAG}" "${DEPLOY_SERVICE}" "${expected_metadata}" <<'REMOTE'
set -eu

image_repository="$1"
image_tag="$2"
service="$3"
expected_metadata="$4"
candidate_image="${image_repository}:${image_tag}"
latest_image="${image_repository}:latest"
metadata_format='{{ index .Config.Labels "org.opencontainers.image.revision" }}:{{ index .Config.Labels "org.opencontainers.image.version" }}'

# The temporary tag is no longer needed after deployment or rollback.
trap 'docker image rm "${candidate_image}" >/dev/null 2>&1 || true' EXIT

cd ~/web
images="$(docker compose config --images "${service}")"
{ printf '%s' "${images}" | grep -Fxq "${latest_image}" ||
  printf '%s' "${images}" | grep -Fxq "${image_repository}"; } || {
  echo "Expected ${latest_image} in Compose images; found: ${images}" >&2
  exit 1
}

loaded_image_id="$(docker image inspect --format '{{.Id}}' "${candidate_image}")"
loaded_metadata="$(docker image inspect --format "${metadata_format}" "${candidate_image}")"
if [ "${loaded_metadata}" != "${expected_metadata}" ]; then
  echo "Transferred image metadata is ${loaded_metadata}; expected ${expected_metadata}" >&2
  exit 1
fi

previous_image_id="$(docker image inspect --format '{{.Id}}' "${latest_image}" 2>/dev/null || true)"
previous_metadata="$(docker image inspect --format "${metadata_format}" "${latest_image}" 2>/dev/null || true)"
docker image tag "${candidate_image}" "${latest_image}"

deploy() {
  expected_metadata="$1"
  docker compose up -d --remove-orphans --no-build --pull never --wait --wait-timeout 300 "${service}" || return
  container_id="$(docker compose ps -q "${service}")" || return
  [ -n "${container_id}" ] || return 1
  running_metadata="$(docker inspect --format "${metadata_format}" "${container_id}")" || return

  if [ "${running_metadata}" != "${expected_metadata}" ]; then
    echo "Recreating ${service}: running image metadata ${running_metadata} differs from ${expected_metadata}" >&2
    docker compose up -d --no-deps --force-recreate --no-build --pull never --wait --wait-timeout 300 "${service}" || return
    container_id="$(docker compose ps -q "${service}")" || return
    [ -n "${container_id}" ] || return 1
    running_metadata="$(docker inspect --format "${metadata_format}" "${container_id}")" || return
  fi

  if [ "${running_metadata}" != "${expected_metadata}" ]; then
    echo "${service} is still using image metadata ${running_metadata}; expected ${expected_metadata}" >&2
    return 1
  fi
  echo "${service} is running image metadata ${running_metadata}"
}

if ! deploy "${expected_metadata}"; then
  if [ -n "${previous_image_id}" ]; then
    docker image tag "${previous_image_id}" "${latest_image}"
    deploy "${previous_metadata}" || echo "Rollback deployment failed" >&2
  fi
  exit 1
fi

if [ -n "${previous_image_id}" ] && [ "${previous_image_id}" != "${loaded_image_id}" ]; then
  docker image rm "${previous_image_id}" >/dev/null 2>&1 ||
    echo "Previous image is still in use; keeping it for now" >&2
fi
REMOTE
