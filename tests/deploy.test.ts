import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('Deploy script', () => {
  function runDeploy(options: { failFirstSsh?: boolean; missingCandidate?: boolean; composeImage?: string; sameImage?: boolean; staleAfterUp?: boolean; staleAfterRecreate?: boolean } = {}) {
    const directory = mkdtempSync(join(tmpdir(), 'taavoni-deploy-'))
    const dockerLog = join(directory, 'docker.log')
    const sshLog = join(directory, 'ssh.log')
    mkdirSync(join(directory, 'web'))

    writeFileSync(
      join(directory, 'docker'),
      [
        '#!/bin/sh',
        'echo "$*" >> "$DOCKER_LOG"',
        'if [ "$1" = compose ] && [ "$2" = config ]; then',
        '  echo "$COMPOSE_IMAGE"',
        '  exit 0',
        'fi',
        'if [ "$1" = compose ] && [ "$2" = ps ]; then',
        '  echo test-container',
        '  exit 0',
        'fi',
        'if [ "$1" = compose ] && [ "$2" = up ]; then',
        '  case " $* " in',
        '    *" --force-recreate "*)',
        '      if [ "$STALE_AFTER_RECREATE" != 1 ]; then cp "$LATEST_IMAGE_FILE" "$RUNNING_IMAGE_FILE"; fi ;;',
        '    *)',
        '      if [ "$STALE_AFTER_UP" != 1 ] || [ -e "$FIRST_UP_DONE" ]; then cp "$LATEST_IMAGE_FILE" "$RUNNING_IMAGE_FILE"; fi',
        '      touch "$FIRST_UP_DONE" ;;',
        '  esac',
        '  exit 0',
        'fi',
        'if [ "$1" = inspect ]; then',
        '  cat "$RUNNING_IMAGE_FILE"',
        '  exit 0',
        'fi',
        'if [ "$1" = image ] && [ "$2" = inspect ]; then',
        '  if [ "$5" = "$CANDIDATE_IMAGE" ]; then',
        '    if [ "$MISSING_CANDIDATE" = 1 ]; then exit 1; fi',
        '    if [ "$SAME_IMAGE" = 1 ]; then echo sha256:old; else echo sha256:new; fi',
        '  else',
        '    echo sha256:old',
        '  fi',
        '  exit 0',
        'fi',
        'if [ "$1" = image ] && [ "$2" = tag ]; then',
        '  if [ "$3" = "$CANDIDATE_IMAGE" ] && [ "$SAME_IMAGE" != 1 ]; then echo sha256:new > "$LATEST_IMAGE_FILE";',
        '  else echo sha256:old > "$LATEST_IMAGE_FILE"; fi',
        'fi',
        'exit 0',
      ].join('\n'),
      { mode: 0o755 },
    )
    writeFileSync(join(directory, 'latest-image'), 'sha256:old\n')
    writeFileSync(join(directory, 'running-image'), 'sha256:old\n')
    writeFileSync(
      join(directory, 'ssh'),
      [
        '#!/bin/sh',
        'echo "$*" >> "$SSH_LOG"',
        'if [ "$FAIL_FIRST_SSH" = 1 ] && [ ! -e "$SSH_ATTEMPTED" ]; then',
        '  touch "$SSH_ATTEMPTED"',
        '  exit 1',
        'fi',
        'for argument do remote="$argument"; done',
        'HOME="$FAKE_HOME" sh -c "$remote"',
      ].join('\n'),
      { mode: 0o755 },
    )

    try {
      const result = spawnSync('bash', ['deploy.sh'], {
        cwd: process.cwd(),
        encoding: 'utf8',
        env: {
          ...process.env,
          PATH: directory + ':' + process.env.PATH,
          DOCKER_LOG: dockerLog,
          SSH_LOG: sshLog,
          SSH_ATTEMPTED: join(directory, 'ssh-attempted'),
          FAKE_HOME: directory,
          COMPOSE_IMAGE: options.composeImage ?? 'example/frontend:latest',
          CANDIDATE_IMAGE: 'example/frontend:123-abcdef0',
          SAME_IMAGE: options.sameImage ? '1' : '0',
          FAIL_FIRST_SSH: options.failFirstSsh ? '1' : '0',
          MISSING_CANDIDATE: options.missingCandidate ? '1' : '0',
          STALE_AFTER_UP: options.staleAfterUp ? '1' : '0',
          STALE_AFTER_RECREATE: options.staleAfterRecreate ? '1' : '0',
          LATEST_IMAGE_FILE: join(directory, 'latest-image'),
          RUNNING_IMAGE_FILE: join(directory, 'running-image'),
          FIRST_UP_DONE: join(directory, 'first-up-done'),
          DEPLOY_HOST: 'localhost',
          DEPLOY_USER: 'test',
          SSH_KNOWN_HOSTS_FILE: join(directory, 'known-hosts'),
          IMAGE_REPOSITORY: 'example/frontend',
          IMAGE_TAG: '123-abcdef0',
          DEPLOY_SERVICE: 'frontend',
        },
      })

      return {
        status: result.status,
        dockerCalls: readFileSync(dockerLog, 'utf8').trim().split('\n'),
        sshCalls: existsSync(sshLog) ? readFileSync(sshLog, 'utf8').trim().split('\n') : [],
      }
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  }

  it('deploys the local image without a registry request and removes the old image', () => {
    const { status, dockerCalls, sshCalls } = runDeploy()

    expect(status).toBe(0)
    expect(dockerCalls).toContain('image tag example/frontend:123-abcdef0 example/frontend:latest')
    expect(dockerCalls).toContain('image rm sha256:old')
    expect(sshCalls).toHaveLength(1)
    expect(sshCalls[0]).toContain('docker compose config --images frontend')
    expect(sshCalls[0]).toContain('example/frontend:latest')
    expect(sshCalls[0]).toContain('docker compose up -d --remove-orphans --no-build --pull never --wait')
    expect(sshCalls[0]).not.toContain('docker compose pull')
    expect(dockerCalls).toContain('inspect --format {{.Image}} test-container')
    expect(dockerCalls.some((call) => call.includes('--force-recreate'))).toBe(false)
  })

  it('deploys only frontend when Compose also lists dependency images', () => {
    const { status, sshCalls } = runDeploy({
      composeImage: 'example/backend:latest\nexample/frontend:latest',
    })

    expect(status).toBe(0)
    expect(sshCalls).toHaveLength(1)
    expect(sshCalls[0]).toContain('docker compose config --images frontend')
    expect(sshCalls[0]).toContain('--wait-timeout 300 frontend')
  })

  it('restores the previous image when deployment fails', () => {
    const { status, dockerCalls, sshCalls } = runDeploy({ failFirstSsh: true })

    expect(status).toBe(1)
    expect(sshCalls).toHaveLength(2)
    expect(dockerCalls).toContain('image tag sha256:old example/frontend:latest')
    expect(dockerCalls).not.toContain('image rm sha256:old')
  })

  it('recreates only the frontend if Compose leaves the old image running', () => {
    const { status, dockerCalls } = runDeploy({ staleAfterUp: true })

    expect(status).toBe(0)
    expect(dockerCalls).toContain(
      'compose up -d --no-deps --force-recreate --no-build --pull never --wait --wait-timeout 300 frontend',
    )
    expect(dockerCalls).toContain('image rm sha256:old')
  })

  it('fails and restores the previous image when recreation remains stale', () => {
    const { status, dockerCalls, sshCalls } = runDeploy({
      staleAfterUp: true,
      staleAfterRecreate: true,
    })

    expect(status).toBe(1)
    expect(sshCalls).toHaveLength(2)
    expect(dockerCalls).toContain('image tag sha256:old example/frontend:latest')
    expect(dockerCalls).not.toContain('image rm sha256:old')
  })

  it('does not change the deployed image when the candidate is missing', () => {
    const { status, dockerCalls, sshCalls } = runDeploy({ missingCandidate: true })

    expect(status).toBe(1)
    expect(dockerCalls).not.toContain('image tag example/frontend:123-abcdef0 example/frontend:latest')
    expect(sshCalls).toEqual([])
  })

  it('does not start Compose when it references another image', () => {
    const { status, dockerCalls } = runDeploy({ composeImage: 'example/other:latest' })

    expect(status).toBe(1)
    expect(dockerCalls).toContain('image tag sha256:old example/frontend:latest')
    expect(dockerCalls.some((call) => call.startsWith('compose up'))).toBe(false)
  })

  it('keeps the running image when the rebuilt image has the same ID', () => {
    const { status, dockerCalls } = runDeploy({ sameImage: true })

    expect(status).toBe(0)
    expect(dockerCalls).not.toContain('image rm sha256:old')
  })
})
