# Put ERPLMS on a server

One setup, used in two ways:

| | Shared cloud | A school's own server |
|---|---|---|
| Who uses it | Many schools, each with its own sign-in | One school or group |
| Where | Your EC2 server | A separate server bought for them |
| Data | One database, separated by school | Only theirs, on their server |
| How to start | The steps below | The same steps, on their server, with their web address |

Everything runs on that one server: website, API, PostgreSQL, Redis and a daily backup. Only the website can be reached from outside.

## What you need

- Ubuntu 24.04 with **2 GB of memory** or more and a 20 GB disk. On AWS: `t4g.small`, region Mumbai (`ap-south-1`).
- Ports open to everyone: **80** and **443**. Port **22** only for your own address. Nothing else.
- A fixed address (on AWS an *Elastic IP*), and a web name that points to it. Sign-in needs HTTPS, so a bare number will not work. For testing, a free name from duckdns.org is enough.

## Start

```bash
# 1. Docker
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER    # then sign out of the server and in again

# 2. Spare memory on disk, because building needs more than running (2 GB servers)
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

# 3. The app
git clone https://github.com/sharmaAbhi001/ERPLMS.git && cd ERPLMS/deploy
sh new-env.sh school.example.com you@example.com
COMPOSE_PARALLEL_LIMIT=1 docker compose build
docker compose up -d
```

Open the address and sign in with `SUPER_ADMIN_EMAIL` and `SUPER_ADMIN_PASSWORD` from `deploy/.env`. Change that password in the app. Keep a copy of `.env` away from the server.

## Everyday commands (in `deploy/`)

| To do | Command |
|---|---|
| See if all is well | `docker compose ps` |
| Read the API log | `docker compose logs --tail 100 api` |
| New version | `git pull`, then `docker compose exec backup backup now`, then `COMPOSE_PARALLEL_LIMIT=1 docker compose build && docker compose up -d` |
| Back up now | `docker compose exec backup backup now` |
| List the backups | `docker compose exec backup backup list` |
| Prove a backup opens | `docker compose exec backup backup check` |
| Free disk from old builds | `docker image prune` |

Never run `docker compose down -v`: the `-v` deletes the database, the uploaded files and the backups.

## Go back to a backup

```bash
docker compose stop web api backup
docker compose run --rm --no-deps backup restore 2026-12-30-020000   # a name from: backup list
docker compose up -d
```

The data from before is not deleted. It stays in the database server as `erplms_before_…`.

## Backups away from the server

Backups on the same disk do not help if the server is lost. **Do this before real school data goes in.** On AWS:

1. Make a private S3 bucket in Mumbai.
2. Give the EC2 server an IAM role that may list the bucket and put objects in it. No keys are saved anywhere.
3. In the server's metadata options, set the hop limit to 2, so the backup container can use the role.
4. Set `BACKUP_REMOTE` in `.env` (an example is there), then `docker compose up -d`, then `backup now`. It says "Copied to the second place".

Old copies in the bucket are not deleted by the app. Add a lifecycle rule to the bucket for that.

## When it grows

1. **Disk filling up:** make the EBS disk bigger in AWS. The server keeps running.
2. **Slow:** change to a bigger server, then raise `DB_CACHE` and `DB_CACHE_TOTAL` in `.env`.
3. **Too big for one server, or it must never stop:** move the database to RDS. Only `DATABASE_URL` in `compose.yml` changes.

The database itself cannot live in S3: S3 is for files and backups, and is too slow for many small reads and writes.
