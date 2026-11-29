import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('Build image', () => {
  function runBuild(canonicalNodeAvailable: boolean, canonicalNginxAvailable: boolean) {
    const directory = mkdtempSync(join(tmpdir(), 'taavoni-build-'))
    const dockerLog = join(directory, 'docker.log')
    const jenkinsfile = readFileSync('Jenkinsfile', 'utf8')
    const buildStage = jenkinsfile.split("stage('Build image')")[1]
    const buildScript = buildStage?.match(/sh '''([\s\S]*?)'''/)?.[1]
    expect(buildScript).toBeDefined()

    writeFileSync(
      join(directory, 'docker'),
      [
        '#!/bin/sh',
        'echo "$*" >> "$DOCKER_LOG"',
        'if [ "$1" = image ] && [ "$2" = inspect ]; then',
        '  if [ "$3" = node:22-alpine ]; then [ "$CANONICAL_NODE" = 1 ]; exit $?; fi',
        '  if [ "$3" = nginx:1.27-alpine ]; then [ "$CANONICAL_NGINX" = 1 ]; exit $?; fi',
        '  exit 1',
        'fi',
        'exit 0',
      ].join('\n'),
      { mode: 0o755 },
    )

    try {
      const result = spawnSync('sh', ['-c', buildScript!], {
        cwd: process.cwd(),
        encoding: 'utf8',
        env: {
          ...process.env,
          PATH: directory + ':' + process.env.PATH,
          DOCKER_LOG: dockerLog,
          CANONICAL_NODE: canonicalNodeAvailable ? '1' : '0',
          CANONICAL_NGINX: canonicalNginxAvailable ? '1' : '0',
          GIT_COMMIT: 'abcdef0',
          GIT_URL: 'https://example.invalid/repo',
          IMAGE_REPOSITORY: 'example/frontend',
          IMAGE_TAG: '123-abcdef0',
        },
      })

      return {
        status: result.status,
        dockerCalls: readFileSync(dockerLog, 'utf8').trim().split('\n'),
      }
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  }

  it('pulls a missing Node base from the Iranian mirror and reuses cached Nginx', () => {
    const { status, dockerCalls } = runBuild(false, true)

    expect(status).toBe(0)
    expect(dockerCalls).toContain('pull docker.arvancloud.ir/node:22-alpine')
    expect(dockerCalls).not.toContain('pull docker.arvancloud.ir/nginx:1.27-alpine')
    expect(dockerCalls).toContain('image tag nginx:1.27-alpine localhost/taavoni-nginx:1.27-alpine')
    expect(dockerCalls.some((call) => call.startsWith('build --pull=false'))).toBe(true)
    expect(dockerCalls.find((call) => call.startsWith('build --pull=false'))).toContain(
      '--label org.opencontainers.image.version=123-abcdef0',
    )
    expect(dockerCalls.join('\n')).not.toContain('docker.io')
  })

  it('pulls a missing Nginx base from the Iranian mirror', () => {
    const { status, dockerCalls } = runBuild(true, false)

    expect(status).toBe(0)
    expect(dockerCalls).toContain('pull docker.arvancloud.ir/nginx:1.27-alpine')
  })

  it('uses cached bases without pulling', () => {
    const { status, dockerCalls } = runBuild(true, true)

    expect(status).toBe(0)
    expect(dockerCalls.some((call) => call.startsWith('pull '))).toBe(false)
  })
})
