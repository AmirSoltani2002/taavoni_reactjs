import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('Deploy script', () => {
  function runDeploy(
    options: {
      failFirstSsh?: boolean;
      missingCandidate?: boolean;
      composeImage?: string;
      sameImage?: boolean;
      staleAfterUp?: boolean;
      staleAfterRecreate?: boolean;
      failFirstUp?: boolean;
      badTransfer?: boolean;
      badTransferVersion?: boolean;
      sameRevisionPrevious?: boolean;
    } = {},
  ) {
    const directory = mkdtempSync(join(tmpdir(), 'taavoni-deploy-'));
    const dockerLog = join(directory, 'docker.log');
    const sshLog = join(directory, 'ssh.log');
    mkdirSync(join(directory, 'web'));

    writeFileSync(
      join(directory, 'docker'),
      [
        '#!/bin/sh',
        'context="${DOCKER_CONTEXT:-local}"',
        'echo "$context $*" >> "$DOCKER_LOG"',
        'if [ "$context" = local ]; then',
        '  if [ "$1" = image ] && [ "$2" = inspect ]; then',
        '    if [ "$MISSING_CANDIDATE" = 1 ]; then exit 1; fi',
        '    echo abcdef0:123-abcdef0',
        '    exit 0',
        '  fi',
        '  if [ "$1" = image ] && [ "$2" = save ]; then printf archive; exit 0; fi',
        '  exit 1',
        'fi',
        'if [ "$1" = image ] && [ "$2" = load ]; then',
        '  cat >/dev/null',
        '  if [ "$SAME_IMAGE" = 1 ]; then echo sha256:host-old > "$REMOTE_CANDIDATE_FILE";',
        '  else echo sha256:new-host > "$REMOTE_CANDIDATE_FILE"; fi',
        '  if [ "$BAD_TRANSFER" = 1 ]; then echo wrong-commit:123-abcdef0 > "$REMOTE_CANDIDATE_REVISION_FILE";',
        '  elif [ "$BAD_TRANSFER_VERSION" = 1 ]; then echo abcdef0:wrong-tag > "$REMOTE_CANDIDATE_REVISION_FILE";',
        '  else echo abcdef0:123-abcdef0 > "$REMOTE_CANDIDATE_REVISION_FILE"; fi',
        '  exit 0',
        'fi',
        'if [ "$1" = image ] && [ "$2" = inspect ]; then',
        '  case "$4" in *revision*)',
        '    if [ "$5" = "$CANDIDATE_IMAGE" ]; then cat "$REMOTE_CANDIDATE_REVISION_FILE";',
        '    else cat "$LATEST_REVISION_FILE"; fi ;;',
        '    *)',
        '    if [ "$5" = "$CANDIDATE_IMAGE" ]; then cat "$REMOTE_CANDIDATE_FILE";',
        '    else cat "$LATEST_IMAGE_FILE"; fi ;;',
        '  esac',
        '  exit $?',
        'fi',
        'if [ "$1" = image ] && [ "$2" = tag ]; then',
        '  if [ "$3" = "$CANDIDATE_IMAGE" ]; then',
        '    cp "$REMOTE_CANDIDATE_FILE" "$LATEST_IMAGE_FILE"',
        '    cp "$REMOTE_CANDIDATE_REVISION_FILE" "$LATEST_REVISION_FILE"',
        '  else',
        '    echo sha256:host-old > "$LATEST_IMAGE_FILE"',
        '    echo "$PREVIOUS_REVISION" > "$LATEST_REVISION_FILE"',
        '  fi',
        '  exit 0',
        'fi',
        'if [ "$1" = image ] && [ "$2" = rm ]; then exit 0; fi',
        'if [ "$1" = compose ] && [ "$2" = config ]; then echo "$COMPOSE_IMAGE"; exit 0; fi',
        'if [ "$1" = compose ] && [ "$2" = ps ]; then echo test-container; exit 0; fi',
        'if [ "$1" = compose ] && [ "$2" = up ]; then',
        '  if [ "$FAIL_FIRST_UP" = 1 ] && [ ! -e "$FIRST_UP_DONE" ]; then touch "$FIRST_UP_DONE"; exit 1; fi',
        '  case " $* " in',
        '    *" --force-recreate "*)',
        '      if [ "$STALE_AFTER_RECREATE" != 1 ]; then cp "$LATEST_IMAGE_FILE" "$RUNNING_IMAGE_FILE"; cp "$LATEST_REVISION_FILE" "$RUNNING_REVISION_FILE"; fi ;;',
        '    *)',
        '      if [ "$STALE_AFTER_UP" != 1 ] || [ -e "$FIRST_UP_DONE" ]; then cp "$LATEST_IMAGE_FILE" "$RUNNING_IMAGE_FILE"; cp "$LATEST_REVISION_FILE" "$RUNNING_REVISION_FILE"; fi',
        '      touch "$FIRST_UP_DONE" ;;',
        '  esac',
        '  exit 0',
        'fi',
        'if [ "$1" = inspect ]; then cat "$RUNNING_REVISION_FILE"; exit 0; fi',
        'exit 1',
      ].join('\n'),
      { mode: 0o755 },
    );
    writeFileSync(join(directory, 'latest-image'), 'sha256:host-old\n');
    writeFileSync(join(directory, 'running-image'), 'sha256:host-old\n');
    writeFileSync(
      join(directory, 'latest-revision'),
      options.sameImage
        ? 'abcdef0:123-abcdef0\n'
        : options.sameRevisionPrevious
          ? 'abcdef0:old-tag\n'
          : 'old-commit:old-tag\n',
    );
    writeFileSync(
      join(directory, 'running-revision'),
      options.sameImage
        ? 'abcdef0:123-abcdef0\n'
        : options.sameRevisionPrevious
          ? 'abcdef0:old-tag\n'
          : 'old-commit:old-tag\n',
    );
    writeFileSync(
      join(directory, 'ssh'),
      [
        '#!/bin/sh',
        'echo "$*" >> "$SSH_LOG"',
        'if [ "$FAIL_FIRST_SSH" = 1 ] && [ ! -e "$SSH_ATTEMPTED" ]; then',
        '  touch "$SSH_ATTEMPTED"',
        '  exit 1',
        'fi',
        'while [ "$#" -gt 0 ]; do',
        '  case "$1" in -o|-p) shift 2 ;; *) shift; break ;; esac',
        'done',
        'HOME="$FAKE_HOME" DOCKER_CONTEXT=remote "$@"',
      ].join('\n'),
      { mode: 0o755 },
    );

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
          FAIL_FIRST_UP: options.failFirstUp ? '1' : '0',
          BAD_TRANSFER: options.badTransfer ? '1' : '0',
          BAD_TRANSFER_VERSION: options.badTransferVersion ? '1' : '0',
          PREVIOUS_REVISION: options.sameImage
            ? 'abcdef0:123-abcdef0'
            : options.sameRevisionPrevious
              ? 'abcdef0:old-tag'
              : 'old-commit:old-tag',
          LATEST_IMAGE_FILE: join(directory, 'latest-image'),
          LATEST_REVISION_FILE: join(directory, 'latest-revision'),
          REMOTE_CANDIDATE_FILE: join(directory, 'remote-candidate'),
          REMOTE_CANDIDATE_REVISION_FILE: join(
            directory,
            'remote-candidate-revision',
          ),
          RUNNING_IMAGE_FILE: join(directory, 'running-image'),
          RUNNING_REVISION_FILE: join(directory, 'running-revision'),
          FIRST_UP_DONE: join(directory, 'first-up-done'),
          DEPLOY_HOST: 'localhost',
          DEPLOY_USER: 'test',
          SSH_KNOWN_HOSTS_FILE: join(directory, 'known-hosts'),
          IMAGE_REPOSITORY: 'example/frontend',
          IMAGE_TAG: '123-abcdef0',
          DEPLOY_SERVICE: 'frontend',
          GIT_COMMIT: 'abcdef0',
        },
      });

      return {
        status: result.status,
        dockerCalls: readFileSync(dockerLog, 'utf8').trim().split('\n'),
        sshCalls: existsSync(sshLog)
          ? readFileSync(sshLog, 'utf8').trim().split('\n')
          : [],
      };
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }

  it('streams the image to the Compose daemon and removes the old image', () => {
    const { status, dockerCalls, sshCalls } = runDeploy();

    expect(status).toBe(0);
    expect(dockerCalls).toContain(
      'local image save example/frontend:123-abcdef0',
    );
    expect(dockerCalls).toContain('remote image load');
    expect(dockerCalls).toContain(
      'remote image tag example/frontend:123-abcdef0 example/frontend:latest',
    );
    expect(dockerCalls).toContain('remote image rm sha256:host-old');
    expect(dockerCalls).toContain(
      'remote image rm example/frontend:123-abcdef0',
    );
    expect(sshCalls).toHaveLength(2);
    expect(sshCalls[0]).toContain('docker image load');
    expect(sshCalls[1]).toContain(
      'sh -s -- example/frontend 123-abcdef0 frontend abcdef0:123-abcdef0',
    );
    expect(dockerCalls).toContain('remote compose config --images frontend');
    expect(dockerCalls).toContain(
      'remote compose up -d --remove-orphans --no-build --pull never --wait --wait-timeout 300 frontend',
    );
    expect(
      dockerCalls.some(
        (call) =>
          call.startsWith('remote inspect --format') &&
          call.includes('revision'),
      ),
    ).toBe(true);
    expect(dockerCalls.join('\n')).not.toContain('pull docker.io');
    expect(dockerCalls.some((call) => call.includes('--force-recreate'))).toBe(
      false,
    );
  });

  it('deploys only frontend when Compose also lists dependency images', () => {
    const { status, dockerCalls } = runDeploy({
      composeImage: 'postgres:16\nexample/frontend:latest',
    });

    expect(status).toBe(0);
    expect(dockerCalls).toContain('remote compose config --images frontend');
    expect(dockerCalls).toContain(
      'remote compose up -d --remove-orphans --no-build --pull never --wait --wait-timeout 300 frontend',
    );
  });

  it('restores the previous image when deployment fails', () => {
    const { status, dockerCalls } = runDeploy({ failFirstUp: true });

    expect(status).toBe(1);
    expect(dockerCalls).toContain(
      'remote image tag sha256:host-old example/frontend:latest',
    );
    expect(dockerCalls).not.toContain('remote image rm sha256:host-old');
  });

  it('does not touch the Compose daemon when image transfer fails', () => {
    const { status, dockerCalls, sshCalls } = runDeploy({ failFirstSsh: true });

    expect(status).toBe(1);
    expect(sshCalls).toHaveLength(1);
    expect(dockerCalls).not.toContain(
      'remote image tag example/frontend:123-abcdef0 example/frontend:latest',
    );
  });

  it('rejects a transferred image with the wrong source revision', () => {
    const { status, dockerCalls } = runDeploy({ badTransfer: true });

    expect(status).toBe(1);
    expect(dockerCalls).not.toContain(
      'remote image tag example/frontend:123-abcdef0 example/frontend:latest',
    );
  });

  it('rejects a transferred image with the wrong build tag', () => {
    const { status, dockerCalls } = runDeploy({ badTransferVersion: true });

    expect(status).toBe(1);
    expect(dockerCalls).not.toContain(
      'remote image tag example/frontend:123-abcdef0 example/frontend:latest',
    );
  });

  it('recreates only the frontend if Compose leaves the old image running', () => {
    const { status, dockerCalls } = runDeploy({ staleAfterUp: true });

    expect(status).toBe(0);
    expect(dockerCalls).toContain(
      'remote compose up -d --no-deps --force-recreate --no-build --pull never --wait --wait-timeout 300 frontend',
    );
    expect(dockerCalls).toContain('remote image rm sha256:host-old');
  });

  it('recreates a stale build even when it has the same source revision', () => {
    const { status, dockerCalls } = runDeploy({
      staleAfterUp: true,
      sameRevisionPrevious: true,
    });

    expect(status).toBe(0);
    expect(dockerCalls).toContain(
      'remote compose up -d --no-deps --force-recreate --no-build --pull never --wait --wait-timeout 300 frontend',
    );
  });

  it('fails and restores the previous image when recreation remains stale', () => {
    const { status, dockerCalls } = runDeploy({
      staleAfterUp: true,
      staleAfterRecreate: true,
    });

    expect(status).toBe(1);
    expect(dockerCalls).toContain(
      'remote image tag sha256:host-old example/frontend:latest',
    );
    expect(dockerCalls).not.toContain('remote image rm sha256:host-old');
  });

  it('does not change the deployed image when the candidate is missing', () => {
    const { status, dockerCalls, sshCalls } = runDeploy({
      missingCandidate: true,
    });

    expect(status).toBe(1);
    expect(dockerCalls.some((call) => call.includes('image save'))).toBe(false);
    expect(sshCalls).toEqual([]);
  });

  it('does not start Compose when it references another image', () => {
    const { status, dockerCalls } = runDeploy({
      composeImage: 'example/other:latest',
    });

    expect(status).toBe(1);
    expect(dockerCalls.some((call) => call.includes('image tag'))).toBe(false);
    expect(
      dockerCalls.some((call) => call.startsWith('remote compose up')),
    ).toBe(false);
  });

  it('keeps the running image when the rebuilt image has the same ID', () => {
    const { status, dockerCalls } = runDeploy({ sameImage: true });

    expect(status).toBe(0);
    expect(dockerCalls).not.toContain('remote image rm sha256:host-old');
  });
});
