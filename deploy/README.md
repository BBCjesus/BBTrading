# Xiaomi Compose deployment

Status: Windows/Linux fixture validation and isolated recovery passed on 2026-11-28; browser trust/import and 24-hour observation remain separate acceptance items.

Source baseline: `4582d64` (main, backup documentation committed and pushed). Work on `feature/xiaomi-compose`; the Windows repository, production and test instances are separate and must not be overwritten.

## Runtime and isolation

The image combines official Node 24.14.1 and Python 3.12.15 Debian images, pinned by digest. Existing npm locks are preserved. `requirements-linux.txt` and `python-constraints.txt` retain the inspected Windows dependency versions; the constrained Linux image built successfully.

One application container runs the existing Node API and Vite preview. Its launcher terminates both children if either fails. Docker init forwards signals and reaps descendants. The API remains on container loopback; only the HTTPS frontend is published. Existing remote access authentication and same-origin checks remain enabled. Desktop startup and default HTTP behavior are unchanged.

No CLI login directories, Docker socket, host runtime or Windows private configurations are mounted. Initial validation has no model credentials, scheduler off, and fictional data only. An API-based AI configuration or separately approved container CLI setup is needed for AI acceptance; host CLI login does not transfer automatically.

Instance paths are `/instance/data`, `/instance/config/user.json`, and `/instance/browser-backups`. `config/access.token`, `server.crt`, and `server.key` must be provisioned in advance. The entrypoint refuses missing paths and never initializes a production instance. Instance root must own all mutable files as UID/GID 1000. The filesystem is read-only except for the instance mount and `/tmp`. Logs rotate at 3 x 10 MB.

## Validation instance

`HOME=/instance/runtime-home` is an isolated mutable home for dependencies such as mootdx that create configuration during import. It is persisted with the instance, without mounting any host home or CLI login. Keep this override when using a read-only application filesystem.

`sh deploy/provision.sh <new-instance-id>` only creates a NEW `/data/docker/bbtrading/<new-instance-id>` and sibling `<new-instance-id>-ca`. It refuses existing targets, checks `/data` is mounted, and generates a private CA outside the application mount. No existing configuration is overwritten. The CA private key must never leave the server or be mounted into the application. The initial validation fixture predates this generalized provisioner and retains its original `validation-ca-20261128` authority path.

Build a versioned image from the isolated source directory:

```sh
docker build --network=host --build-arg HTTP_PROXY=http://127.0.0.1:7890 --build-arg HTTPS_PROXY=http://127.0.0.1:7890 -t bbtrading:4582d64-validation .
```

The proxy arguments apply to build commands only. Image resolution uses Docker's existing network configuration; do not silently restart Docker or rewrite Mihomo to fix a failed pull. Source archives must exclude credentials, instance state, dependencies and `.git`; use explicit tracked/candidate files.

Invoke Compose with a protected environment file specifying `BBTRADING_IMAGE`, `BBTRADING_INSTANCE_DIR`, `BBTRADING_PUBLIC_URL`, `BBTRADING_BIND_IP`, `BBTRADING_HOST_PORT` and `BBTRADING_SCHEDULER=off`. Validate with `docker compose --env-file validation.env -f compose.yaml config --quiet` (never display the expanded configuration). Start with a distinct Compose project name for validation. The default host binding is loopback and port 15932. LAN publishing must bind only 192.168.5.13.

HTTPS client trust is separate from container health. Trust only the intended public CA certificate on each client after checking its fingerprint; never disable browser security. Existing browser IndexedDB and localStorage are origin-specific. A new server URL does not migrate them or provide cross-device synchronization. Use application-level exports/imports after protecting the destination browser; never copy an entire browser profile.

## Acceptance and cutover

1. Windows typechecks, build and targeted existing tests; repeat the same checks in Linux using only fixtures.
2. Verify HTTPS authentication, root HTML, proxied health, origin rejection, and no host API port publishing.
3. Exercise a fictional watch list and browser backup export; restart the application, verify persistence, then exercise process failure recovery. Never connect validation to Windows production data.
4. Verify required public data sources without model calls; validate AI only after a configuration choice and credentials are available, without silently changing models.
5. Before copying live files, define a consistent read point and pause only the approved writer. Back up source data and private configuration separately; retain original Windows data. Restore to a NEW server directory and verify its hashes before startup. Browser import is an independent step.
6. Record actual image ID, source revision, npm lock digests, Python installed versions and data snapshot ID. The inspected Windows active manifest lacks a source revision, so HEAD alone is not its deployment identity.
7. Establish application backups, check retention and an isolated restoration, then run and observe 24 hours before claiming continuous-operation acceptance. Portainer backups do not back up BBTrading.

## Rollback

`deploy/backup.sh` creates consistent local backups under `/data/backup/bbtrading/<date>/<batch>` using a single lock. If the app is running, it stops only this Compose app for the snapshot and restarts it with a health check via an exit trap. Archives include the instance and its CA, so they are private, mode 600 inside mode 700 directories. Every archived file is hashed; a COMPLETE marker is written only after full archive validation. It never prunes, uploads credentials or changes existing backup jobs. A stopped app is not started by backup. An existing user cron facility can schedule it at 03:45 Asia/Shanghai without sudo or enabling user linger. Before editing cron, preserve its exact prior contents privately and append only a unique BBTrading block.

Validation can be stopped with its explicit Compose project without changing Windows. Never use `down -v`, prune, broad deletion or host service restarts. Preserve the image and new instance directories for diagnosis. Production image rollback requires a compatible matching data snapshot; reverting a Git commit is not a data rollback. No cleanup of old backups is part of this change.

## Recorded validation

Current deployment (2026-11-28): runtime source `b977cbe`, `bbtrading:b977cbe`, HTTPS `192.168.5.13:5931`, instance `/data/docker/bbtrading/production-20261128`. Documentation commits after this runtime revision do not imply rebuilding the image. Windows main remains `4582d64`; the deployment branch is separate and main was not merged or switched.

Protected application backup runs at 03:45 Asia/Shanghai, briefly stopping only this app (about 15 seconds measured). Kuma 2.5.12 is private on host loopback 3001, with authenticated host health pushes and HTTPS access-gate monitors; it does not receive the business access token. Kuma uses a consistent SQLite backup at 04:00. Both initial backups and independent restoration checks passed; first daily timer receipts remain pending. External notifications are deferred by the user.

Windows `BBTrading-Xiaomi-Pull-Daily` pulls sanitized business exports at 20:15 to `H:/backup/xiaomi-bbtrading`; initial archive verification covered 2773 members and a real Task Scheduler run returned 0. It needs the Lenovo user logged in, AC power and network, with missed starts allowed and no wake. This business copy excludes private server configuration/certificate keys; disaster rebuild requires reprovisioning those. No historical backup pruning was enabled.

Observation began at 2026-11-28 23:12:34 Asia/Shanghai. A 24-hour review is due no earlier than 2026-11-29 23:12:34 and must distinguish planned backup maintenance from unexpected failures. Browser import and real AI calls are not accepted by fixture tests. Existing Windows and server instances keep separate data.

The original failed experimental image is not a rollback baseline. `production.env.before-image-owner-fix` is diagnostic only; use the first healthy Linux baseline `b977cbe`, a verified restore to a new directory, or the preserved Windows instance with its original data. Do not silently merge divergent business data.

Source archives are extracted into private host directories. The image COPY explicitly owns source files as UID/GID 1000, and entrypoint syntax/readability is checked after switching to that user. This avoids inheriting root-owned 0700 directories from a restrictive host umask.

- Windows: frontend/backend typechecks and frontend build passed; 47 existing Node fixture tests and 11 Python tests passed. Worktree tests explicitly use `BBTRADING_TEST_PYTHON` and `PYTHONPATH` instead of assuming an adjacent environment.
- Linux: constrained image built, same 47 Node and 11 Python tests passed as UID/GID 1000. Test-only Vite cache locations use temporary mounts; runtime uses Vite's runner config loader without writing to the application image.
- Synthetic instance: HTTPS with trusted test CA, login cookie security, unauthenticated rejection, same-origin protection, self-selected data persistence and browser export passed.
- Recovery: stopped-instance archive checksum, all seven restored instance files, a separate restored container, graceful stop/start and forced launcher failure/restart passed. No Windows production data was used in these tests.
- No real AI calls or browser-profile overwrite occurred. The user chose to configure AI after deployment. Existing remote mode intentionally locks background newspaper model changes; browser investment AI settings are a separate mechanism.
- Full browser interactions, live data-source acceptance, notification delivery and 24-hour observation must not be inferred from these fixture results.
