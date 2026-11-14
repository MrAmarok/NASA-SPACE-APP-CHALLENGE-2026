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
The workflow uses the Forgejo actor as the registry username and never stores
the token in an image layer or build argument.

The backend image starts the API on port `3000`. Apply database migrations
before starting it:

```bash
bun run db:migrate
```

The simulation image starts the monitor on port `3002`. The same image can run
the bridge or a device by overriding its command in Compose.
