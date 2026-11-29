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

candidate_image="${IMAGE_REPOSITORY}:${IMAGE_TAG}"
candidate_image_id="$(docker image inspect --format '{{.Id}}' "${candidate_image}")"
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
  "${IMAGE_REPOSITORY}" "${IMAGE_TAG}" "${DEPLOY_SERVICE}" "${candidate_image_id}" <<'REMOTE'
set -eu

image_repository="$1"
image_tag="$2"
service="$3"
expected_image_id="$4"
candidate_image="${image_repository}:${image_tag}"
latest_image="${image_repository}:latest"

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
if [ "${loaded_image_id}" != "${expected_image_id}" ]; then
  echo "Transferred image is ${loaded_image_id}; expected ${expected_image_id}" >&2
  exit 1
fi

previous_image_id="$(docker image inspect --format '{{.Id}}' "${latest_image}" 2>/dev/null || true)"
docker image tag "${candidate_image}" "${latest_image}"

deploy() {
  expected="$1"
  docker compose up -d --remove-orphans --no-build --pull never --wait --wait-timeout 300 "${service}" || return
  container_id="$(docker compose ps -q "${service}")" || return
  [ -n "${container_id}" ] || return 1
  running_image_id="$(docker inspect --format '{{.Image}}' "${container_id}")" || return

  if [ "${running_image_id}" != "${expected}" ]; then
    echo "Recreating ${service}: running image ${running_image_id} differs from ${expected}" >&2
    docker compose up -d --no-deps --force-recreate --no-build --pull never --wait --wait-timeout 300 "${service}" || return
    container_id="$(docker compose ps -q "${service}")" || return
    [ -n "${container_id}" ] || return 1
    running_image_id="$(docker inspect --format '{{.Image}}' "${container_id}")" || return
  fi

  if [ "${running_image_id}" != "${expected}" ]; then
    echo "${service} is still using ${running_image_id}; expected ${expected}" >&2
    return 1
  fi
  echo "${service} is running image ${running_image_id}"
}

if ! deploy "${expected_image_id}"; then
  if [ -n "${previous_image_id}" ]; then
    docker image tag "${previous_image_id}" "${latest_image}"
    deploy "${previous_image_id}" || echo "Rollback deployment failed" >&2
  fi
  exit 1
fi

if [ -n "${previous_image_id}" ] && [ "${previous_image_id}" != "${expected_image_id}" ]; then
  docker image rm "${previous_image_id}" >/dev/null 2>&1 ||
    echo "Previous image is still in use; keeping it for now" >&2
fi
REMOTE
