pipeline {
    agent any

    options {
        skipDefaultCheckout(true)
        disableConcurrentBuilds()
        timestamps()
        timeout(time: 30, unit: 'MINUTES')
    }

    environment {
        IMAGE_REPOSITORY = 'amirsoltani/taavoni-frontend'
        DEPLOY_HOST = 'host.docker.internal'
        DEPLOY_PORT = '22'
        DEPLOY_USER = 'taavoni'
        DEPLOY_SERVICE = 'frontend'
    }

    stages {
        stage('Checkout') {
            steps {
                deleteDir()
                script {
                    def scmVars = checkout scm
                    env.GIT_COMMIT = scmVars.GIT_COMMIT
                    env.GIT_URL = scmVars.GIT_URL
                }
            }
        }

        stage('Install dependencies') {
            steps {
                sh 'npm ci'
            }
        }

        stage('Test tests/') {
            steps {
                sh 'npm run lint:test'
                sh 'npm test -- tests'
            }
        }

        stage('Build application') {
            steps {
                sh 'npm run build'
            }
        }

        stage('Prepare image tag') {
            steps {
                script {
                    def shortCommit = sh(
                        script: 'git rev-parse --short=7 HEAD',
                        returnStdout: true
                    ).trim()

                    env.IMAGE_TAG = "${env.BUILD_NUMBER}-${shortCommit}"
                }
            }
        }

        stage('Build image') {
            steps {
                sh '''
                    set -eu
                    if ! docker image inspect localhost/taavoni-node:22-alpine >/dev/null 2>&1; then
                      if docker image inspect node:22-alpine >/dev/null 2>&1; then
                        docker image tag node:22-alpine localhost/taavoni-node:22-alpine
                      else
                        docker pull docker.arvancloud.ir/node:22-alpine
                        docker image tag docker.arvancloud.ir/node:22-alpine localhost/taavoni-node:22-alpine
                      fi
                    fi
                    if ! docker image inspect localhost/taavoni-nginx:1.27-alpine >/dev/null 2>&1; then
                      if docker image inspect nginx:1.27-alpine >/dev/null 2>&1; then
                        docker image tag nginx:1.27-alpine localhost/taavoni-nginx:1.27-alpine
                      else
                        docker pull docker.arvancloud.ir/nginx:1.27-alpine
                        docker image tag docker.arvancloud.ir/nginx:1.27-alpine localhost/taavoni-nginx:1.27-alpine
                      fi
                    fi
                    docker build --pull=false \
                      --label org.opencontainers.image.revision="$GIT_COMMIT" \
                      --label org.opencontainers.image.version="$IMAGE_TAG" \
                      --label org.opencontainers.image.source="$GIT_URL" \
                      --tag "$IMAGE_REPOSITORY:$IMAGE_TAG" .
                '''
            }
        }

        stage('Deploy') {
            when {
                branch 'main'
            }
            steps {
                sshagent(credentials: ['production-ssh-key']) {
                    withCredentials([file(
                        credentialsId: 'production-known-hosts',
                        variable: 'SSH_KNOWN_HOSTS_FILE'
                    )]) {
                        sh './deploy.sh'
                    }
                }
            }
        }
    }

    post {
        always {
            sh '''
                if [ -n "${IMAGE_TAG:-}" ]; then
                  docker image rm "$IMAGE_REPOSITORY:$IMAGE_TAG" >/dev/null 2>&1 || true
                fi
            '''
            deleteDir()
        }
    }
}
