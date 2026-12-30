# Put ERPLMS on a server

One setup, used in two ways:

| | Shared cloud | A school's own server |
|---|---|---|
| Who uses it | Many schools, each with its own sign-in | One school or group |
| Where | Your EC2 server | A separate server bought for them |
| Data | One database, separated by school | Only theirs, on their server |
| How to start | The steps below | The same steps, on their server, with their web address |

Everything runs on that one server, in 4 containers. Nothing outside it is needed.

| Container | Work | Open to the internet |
|---|---|---|
| `web` | Website and HTTPS | Yes |
| `api` | The server. At start it builds or updates the database by itself | Only through `web` |
| `db` | PostgreSQL | No |
| `redis` | Cache | No |

A fifth container, `backup`, makes a backup every day. It is **off** at first, which is fine for a demo. Turn it on before real school data goes in: write `COMPOSE_PROFILES=backup` in `.env`, then `docker compose up -d --build`.

## Way 1: AWS, with automatic releases

```text
push to main -> GitHub tests it -> GitHub builds 2 images -> ECR keeps them -> SSM tells the server to start them
```

PostgreSQL and Redis are ready-made images, so only `web` and `api` are built. The server never builds anything. If a new version does not become healthy, the server goes back to the one before. There are no AWS keys in GitHub, and no open SSH port.

Do this once, in the region Mumbai (`ap-south-1`):

1. **Rights and image storage.** CloudFormation > Create stack > Upload a template: `deploy/aws-setup.yml`. Name it `erplms`. Tick the box about IAM names. When it is finished, copy `ReleaseRoleArn` from the Outputs tab.
2. **Server.** EC2 > Launch instance:
   - Ubuntu Server 24.04, `t3.small` (x86) or `t4g.small` (Arm), 20 GB `gp3`
   - Key pair: *Proceed without a key pair*
   - Network: allow HTTP and HTTPS from the internet. Do **not** allow SSH.
   - Advanced details > IAM instance profile: `erplms-server`
   - Add a tag: key `App`, value `erplms`
3. **Address.** Give the server an Elastic IP and point your web name to it. A free name from duckdns.org is enough for a test.
4. **Get the server ready.** EC2 > the server > Connect > Session Manager, then:
   ```bash
   curl -fsSL https://raw.githubusercontent.com/sharmaAbhi001/ERPLMS/main/deploy/server-setup.sh -o /tmp/setup.sh
   sudo sh /tmp/setup.sh school.example.com you@example.com
   ```
5. **GitHub.** Repository > Settings > Secrets and variables > Actions:
   - Secret `AWS_ROLE_ARN`: the value from step 1
   - Variable `DEPLOY`: `on`
   - Variable `SERVER_ARCH`: `arm64`, only for a `t4g` server
6. **Switch on the automatic runs.** In `.github/workflows/release.yml`, remove the `#` marks under `on:`. Until then it runs only by hand. Merge `dev` into `main`.
7. **First release.** Actions > Test and release > Run workflow, on `main`.

Work on `dev` as usual: it is tested, not released. Merging into `main` releases it.

A new version may change the database. Going back starts the older program again, but does not undo a change to the database.

## Way 2: any other server, by hand

For a school's own server outside AWS. Ubuntu 24.04, 2 GB of memory, ports 80 and 443 open, and a web name that points to it.

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
sudo git clone https://github.com/sharmaAbhi001/ERPLMS.git /opt/erplms && cd /opt/erplms/deploy
sudo sh new-env.sh school.example.com you@example.com
sudo env COMPOSE_PARALLEL_LIMIT=1 docker compose build
sudo docker compose up -d
```

## First sign-in

`sudo grep SUPER_ADMIN /opt/erplms/deploy/.env` shows the email and password. Change that password in the app, and keep a copy of `.env` away from the server.

## Everyday commands

In `/opt/erplms/deploy`, with `sudo` in front.

| To do | Command |
|---|---|
| See if all is well | `docker compose ps` |
| Read the API log | `docker compose logs --tail 100 api` |
| New version (Way 2 only) | `docker compose exec backup backup now` (if backups are on), `git pull`, then `COMPOSE_PARALLEL_LIMIT=1 docker compose build && docker compose up -d` |
| Back up now (this and the next two need backups on) | `docker compose exec backup backup now` |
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
