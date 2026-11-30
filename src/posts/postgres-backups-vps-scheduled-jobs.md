---
title: "Automated PostgreSQL Backups on a VPS: pg_dump, Retention and Failure Alerts"
description: Automated PostgreSQL backups on a VPS with pg_dump, a safe bash script, retention, off-site copies, restore tests and alerts when a nightly backup job fails.
date: 2026-12-15
tags: [postgresql, backups, vps, oxmgr, scheduled-jobs, devops]
keywords: [automated postgresql backups, pg_dump backup script, postgres backup cron, postgresql backup retention, pg_dump custom format, pg_restore test, postgres backup vps, backup job failure alert]
author: Oxmgr Team
---

# Automated PostgreSQL Backups on a VPS: pg_dump, Retention and Failure Alerts

Most small teams running PostgreSQL on a VPS have a backup script. Far fewer know whether it ran last night, whether the file it wrote can be restored, and what happens when the disk fills up. Automated PostgreSQL backups are only useful if three things hold: the dump is correct, old dumps are cleaned up so the job does not eventually kill the server, and someone hears about it when a run fails.

This guide builds that setup from scratch: a `pg_dump` script that fails loudly, retention by age, an optional off-site copy with rclone or restic, a restore test with `pg_restore`, and a nightly schedule in oxmgr with an alert on `job_failed`.

## What a good PostgreSQL backup script needs

Before the code, the requirements:

- **A consistent dump.** `pg_dump` takes a consistent snapshot of one database, even while the application keeps writing. You do not need to stop anything.
- **Custom format.** `pg_dump --format=custom` (`-Fc`) writes a compressed archive that `pg_restore` can restore selectively (one table, schema only, in parallel). It is compressed by default, so piping it through `gzip` gains little. Plain SQL dumps piped through `gzip` work too, but you lose selective restore.
- **Timestamped names.** One file per run, sortable by name, in UTC so daylight saving time never produces duplicates.
- **Fail loudly.** If `pg_dump` fails halfway, the script must exit non-zero and must not leave a truncated file that looks like a valid backup.
- **Retention only after success.** Deleting old backups before you have a new good one is how people end up with zero backups.
- **No passwords in the script.** Credentials go in `.pgpass`.

## Credentials with .pgpass

`pg_dump` reads passwords from `~/.pgpass` of the user running it. Each line is `hostname:port:database:username:password`:

```bash
# as the user that will run the backup job
echo '127.0.0.1:5432:app:backup:a-long-random-password' >> ~/.pgpass
chmod 600 ~/.pgpass
```

libpq ignores the file if it is readable by group or others, so the `chmod` is not optional. Alternatively, set `PGPASSFILE` to point at a file elsewhere.

A dedicated role with read access is better than dumping as the application user or as `postgres`. On PostgreSQL 14 and newer, the built-in `pg_read_all_data` role covers this:

```sql
CREATE ROLE backup WITH LOGIN PASSWORD 'a-long-random-password';
GRANT pg_read_all_data TO backup;
```

On older versions, grant `SELECT` on the tables and sequences the dump needs, or run the job as a role that owns the database.

## The backup script

Save this as `/srv/app/scripts/pg-backup.sh`:

```bash
#!/usr/bin/env bash
# Nightly PostgreSQL backup: custom-format dump, verify, retention, optional off-site copy.
set -euo pipefail
umask 077   # backups are readable by the owner only

DB_NAME="${DB_NAME:-app}"
DB_USER="${DB_USER:-backup}"
DB_HOST="${DB_HOST:-127.0.0.1}"
DB_PORT="${DB_PORT:-5432}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/postgres}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
target="${BACKUP_DIR}/${DB_NAME}_${stamp}.dump"
partial="${target}.partial"

mkdir -p "$BACKUP_DIR"

# Remove the half-written file if anything below fails.
trap 'rm -f "$partial"' EXIT

echo "dumping ${DB_NAME} to ${target}"
pg_dump \
  --host="$DB_HOST" --port="$DB_PORT" --username="$DB_USER" \
  --no-password \
  --format=custom \
  --file="$partial" \
  "$DB_NAME"

# Cheap integrity check: the archive's table of contents must be readable.
pg_restore --list "$partial" > /dev/null

# Only a complete, readable dump gets its final name.
mv "$partial" "$target"
echo "dump ok: $(du -h "$target" | cut -f1)"

# Optional off-site copy (see below). Unset means skip.
if [[ -n "${RCLONE_REMOTE:-}" ]]; then
  rclone copy "$target" "$RCLONE_REMOTE"
  echo "copied to ${RCLONE_REMOTE}"
fi

# Retention runs last, so a failed dump never deletes old backups.
find "$BACKUP_DIR" -maxdepth 1 -type f -name "${DB_NAME}_*.dump" \
  -mtime +"$RETENTION_DAYS" -print -delete
```

```bash
chmod 700 /srv/app/scripts/pg-backup.sh
sudo mkdir -p /var/backups/postgres
sudo chown "$USER": /var/backups/postgres
```

A few details worth understanding:

- `set -euo pipefail` makes the script stop at the first failing command, treat unset variables as errors, and fail a pipeline if any part of it fails. Without it, a failed `pg_dump` would be followed by a cheerful "dump ok".
- `--no-password` makes `pg_dump` fail immediately instead of waiting for a password prompt that nobody will answer if `.pgpass` is missing or wrong.
- Writing to `.partial` and renaming at the end means every file named `*.dump` is complete. The `trap` cleans up the partial file on failure.
- `pg_restore --list` reads the archive's table of contents. It catches truncated or corrupt files cheaply, but it is not a full restore test (that comes later).
- `find -mtime +14` matches files modified more than 14 full days ago (so in practice 15 days and older). Adjust `RETENTION_DAYS` to your needs and your disk.
- The script prints what it does. When it runs under oxmgr, that output ends up in the job's logs, and the last stderr lines end up in failure alerts.

Run it once by hand and look at the result:

```bash
/srv/app/scripts/pg-backup.sh
ls -lh /var/backups/postgres
```

### Roles and other databases

`pg_dump` dumps one database. It does not include roles or tablespaces, which are cluster-wide. If you need to rebuild a server from scratch, also dump the globals now and then:

```bash
pg_dumpall --globals-only --host=127.0.0.1 --username=postgres --no-password > /var/backups/postgres/globals.sql
```

This needs a superuser connection. For several databases, call the script once per database with a different `DB_NAME`, or loop over them.

## Off-site copies: rclone or restic

A backup on the same disk as the database protects against `DROP TABLE`, not against losing the VPS. Pick one of these.

**Option A: rclone.** rclone copies files to almost any storage provider (S3-compatible buckets, Backblaze B2, SFTP and many more). Configure a remote once with `rclone config`, then set `RCLONE_REMOTE`, for example `RCLONE_REMOTE="b2:my-bucket/postgres"`. The script above copies each new dump after it is verified. Set a lifecycle rule on the bucket so old objects expire, because the local `find` only cleans the local directory.

**Option B: restic.** restic makes encrypted, deduplicated snapshots and has its own retention policy. Instead of the rclone block, you could back up the whole directory:

```bash
# expects RESTIC_REPOSITORY and RESTIC_PASSWORD_FILE in the environment
restic backup /var/backups/postgres
restic forget --keep-daily 14 --keep-weekly 8 --prune
```

Custom-format dumps are already compressed, so deduplication between nightly dumps is limited. The main win with restic is client-side encryption and a single retention policy. With rclone, consider rclone's `crypt` remote if the bucket is with a third party.

Either way, keep the off-site credentials readable only by the backup user.

## Run it on a schedule with oxmgr

You could put this in crontab. The trouble with cron is that a failing job is silent by default: output goes to local mail that nobody reads (see [cron jobs vs process managers](/blog/cron-jobs-vs-process-managers) for the longer comparison). oxmgr 0.7 added scheduled jobs: a command that starts at each occurrence of a cron expression, runs to completion and is never kept running or auto-restarted.

In an oxfile:

```toml
version = 1

[[apps]]
name = "pg-backup"
command = "/srv/app/scripts/pg-backup.sh"
cwd = "/srv/app"
schedule = "0 3 * * *"    # every day at 03:00 UTC
env = { DB_NAME = "app", RETENTION_DAYS = "14", BACKUP_DIR = "/var/backups/postgres" }
```

```bash
oxmgr validate ./oxfile.toml
oxmgr apply ./oxfile.toml
```

Or from the CLI:

```bash
oxmgr start "/srv/app/scripts/pg-backup.sh" --name pg-backup --schedule "0 3 * * *"
```

Things to know about scheduled jobs:

- The job is registered with status `scheduled` and does not run until the first occurrence. To run it right away, use `oxmgr restart pg-backup`.
- A run counts as failed on a non-zero exit code or a signal. The next occurrence runs as usual.
- If a run is still going when the next occurrence comes due, that occurrence is skipped, so a slow dump never overlaps with the next one.
- `oxmgr stop pg-backup` pauses the schedule until the next `restart`.
- Five-field cron expressions work, as do six-field ones with a leading seconds field.
- In the current release, the next occurrence is calculated in UTC (the code evaluates the expression against UTC time). On a server set to UTC this changes nothing; elsewhere, convert "3 a.m. local" to UTC.
- The job runs as the user the oxmgr daemon runs as, so `.pgpass` must be in that user's home. If the daemon is a service, the [system services docs](/docs/system-services) explain how it is installed.

The full field reference is in the [configuration docs](/docs/configuration).

## Alerts when the backup job fails

A backup that fails silently for three weeks is the classic disaster. oxmgr sends `job_failed` to every notification channel by default. Create `notify.toml` in the oxmgr home directory (`~/.local/share/oxmgr` on Linux):

```toml
host = "db-1"

[[channel]]
name = "ops"
type = "slack"
url = "https://hooks.slack.com/services/T000/B000/XXXX"
events = ["crashed", "errored", "job_failed"]

[[channel]]
name = "phone"
type = "ntfy"
url = "https://ntfy.sh/oxmgr-3f9c2a7e1b0d4c58a6e2f71d9b34c0e8"
processes = ["pg-backup"]
events = ["job_failed"]
```

```bash
chmod 600 ~/.local/share/oxmgr/notify.toml
oxmgr notify test --channel ops --event job_failed
```

A `job_failed` message includes the duration, trigger and next run, plus the last stderr lines. When `pg_dump` cannot connect, those lines contain its actual error (for example a password authentication failure), so you often know the cause before you log in. Setting up a phone channel is covered in detail in [push notifications with ntfy](/blog/ntfy-push-alerts-server-crashes).

If you want a positive signal too, add `job_succeeded` to a low-priority channel's `events`. Silence then means something is wrong with the alerting itself.

## Checking runs: oxmgr status and the History tab

oxmgr keeps the last 20 runs of each job with start time, duration, exit code, signal and trigger (`schedule` or `manual`):

```bash
oxmgr list               # shows the next run time of each job
oxmgr status pg-backup   # next run and last run
oxmgr logs pg-backup --lines 50
```

In the web dashboard, the process drawer has a History tab. For a scheduled job it shows the schedule, the next run, the success rate and a chart of the last runs, so a dump that is getting slower every week stands out. Run history is kept in `history.jsonl` in the oxmgr home directory, so it survives a daemon restart.

## Test your restores

A backup you have never restored is a hope, not a backup. Restore into a scratch database regularly:

```bash
#!/usr/bin/env bash
# Restore the newest dump into a throwaway database and run a sanity query.
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/var/backups/postgres}"
DB_NAME="${DB_NAME:-app}"
TEST_DB="${DB_NAME}_restore_test"

latest="$(ls -1 "$BACKUP_DIR"/"${DB_NAME}"_*.dump | sort | tail -n 1)"
echo "restoring ${latest} into ${TEST_DB}"

dropdb --if-exists --no-password "$TEST_DB"
createdb --no-password "$TEST_DB"
pg_restore --no-password --no-owner --exit-on-error --jobs=2 --dbname="$TEST_DB" "$latest"

psql --no-password --dbname="$TEST_DB" --tuples-only --command="SELECT count(*) FROM users;"
dropdb --no-password "$TEST_DB"
echo "restore test ok"
```

`dropdb`, `createdb`, `pg_restore` and `psql` connect with the usual libpq defaults, so set `PGHOST`, `PGPORT` and `PGUSER` in the job's `env` if you are not using the local socket. This needs a role that may create databases, so use a different `.pgpass` entry from the read-only backup role. Replace the `users` query with something that would catch an empty or broken restore in your schema. `--exit-on-error` makes `pg_restore` stop at the first error instead of carrying on and returning a warning count.

Because it is just another script, you can schedule it as a second job, for example weekly on Sunday morning, and get `job_failed` alerts for it too:

```toml
[[apps]]
name = "pg-restore-test"
command = "/srv/app/scripts/pg-restore-test.sh"
cwd = "/srv/app"
schedule = "0 5 * * 0"
```

When you need a real restore, the same commands apply, pointed at a new database. Restore into a fresh database, check it, then switch the application over, instead of restoring on top of the broken one.

## FAQ

### How do I automate PostgreSQL backups on Linux?

Write a script that runs `pg_dump --format=custom` into a timestamped file, stops on errors with `set -euo pipefail`, deletes old files after a successful dump, and copies the result off the server. Then run it on a schedule (cron, a systemd timer or an oxmgr scheduled job) with an alert when a run fails.

### Should I gzip pg_dump output?

Not for custom format. `pg_dump -Fc` output is already compressed. Gzip makes sense for plain SQL dumps (`pg_dump | gzip`), but custom format gives you selective and parallel restore with `pg_restore`.

### Where should pg_dump get the password from?

From `~/.pgpass` of the user running the backup, with mode `600`, or from a file pointed to by `PGPASSFILE`. Avoid hard-coding `PGPASSWORD` in scripts, crontabs or config files that get copied around and committed.

### How long should I keep PostgreSQL backups?

It depends on how long it could take you to notice a problem. Two weeks of daily local dumps plus several weeks or months of off-site copies is a reasonable start for a small application. Keep at least one restore-tested dump outside the server at all times.
