# Forgejo CI/CD

The Forgejo workflow in `.forgejo/workflows/ci-cd.yml` runs backend and
simulation checks for pull requests and builds both container images.

On pushes to `main`, it publishes:

```text
git.thierry.id/ichiidev/hackathon-nasa/backend:latest
git.thierry.id/ichiidev/hackathon-nasa/backend:sha-<12-character-commit>
git.thierry.id/ichiidev/hackathon-nasa/simulation:latest
git.thierry.id/ichiidev/hackathon-nasa/simulation:sha-<12-character-commit>
```

The workflow downloads the Docker CLI at runtime and uses the `DOCKER_HOST`
provided by the DinD service. The runner must therefore be able to reach the
configured Docker daemon, but Docker does not need to be installed in the
runner image itself. Configure a repository or organization secret named
`FORGEJO_TOKEN` with permission to write packages.

## DinD runner configuration

The Compose environment variable on the runner container is not automatically
forwarded to Forgejo job containers. Add the following to
`/data/runner-config.yml`:

```yaml
runner:
  envs:
    DOCKER_HOST: tcp://127.0.0.1:2375

container:
  docker_host: tcp://docker-in-docker:2375
  network: host
```

Keep the runner container's existing `DOCKER_HOST=tcp://docker-in-docker:2375`
environment variable. Restart the runner after changing the configuration.
`container.network: host` is required because the job container cannot resolve
the Compose service name `docker-in-docker`; with host networking, its
`127.0.0.1:2375` endpoint reaches the isolated DinD daemon.
The workflow uses the Forgejo actor as the registry username and never stores
the token in an image layer or build argument.

The backend image starts the API on port `3000`. Apply database migrations
before starting it:

```bash
bun run db:migrate
```

The simulation image starts the monitor on port `3002`. The same image can run
the bridge or a device by overriding its command in Compose.
