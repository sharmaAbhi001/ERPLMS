#!/bin/sh
# backup daily            one backup a day, for ever (what the server runs)
# backup now              one backup now
# backup list             the backups on this server
# backup check [name]     proves a backup can be opened again; changes nothing
# backup restore <name>   puts the school data back to that backup
# backup healthy          fails when the newest backup is older than 26 hours
set -eu
cd /backups

newest() { ls -1d 20*-* 2>/dev/null | sort | tail -n 1; }

make_backup() {
  name=$(date +%Y-%m-%d-%H%M%S)
  rm -rf .part && mkdir .part
  pg_dump --format=custom --file=.part/database.dump
  tar -czf .part/uploads.tar.gz -C /uploads .
  # Reading both back catches a file cut short by a full disk.
  pg_restore --list .part/database.dump > /dev/null
  tar -tzf .part/uploads.tar.gz > /dev/null
  mv .part "$name"
  echo "Backup $name is ready ($(du -sh "$name" | cut -f1))"

  if [ -n "${BACKUP_REMOTE:-}" ]; then
    if rclone copy "$name" "$BACKUP_REMOTE/$name"; then
      echo "Copied to the second place"
    else
      echo "WARNING: could not copy $name to the second place" >&2
      touch .copy-failed
      return 1
    fi
    rm -f .copy-failed
  fi

  # Counts backups, not days, so a server that was off keeps its old ones.
  ls -1d 20*-* | sort -r | tail -n "+$((BACKUP_DAYS + 1))" | while read -r old; do rm -rf "./$old"; done
}

pick() {
  name=${1:-$(newest)}
  if [ -z "$name" ] || [ ! -f "$name/database.dump" ]; then
    echo "No such backup: ${name:-none made yet}. See: backup list" >&2
    exit 1
  fi
}

case "${1:-daily}" in
  daily)
    # A new server gets one at once. After that, one a day, the first time it is past BACKUP_HOUR.
    while :; do
      today=$(date +%Y-%m-%d)
      if [ -z "$(newest)" ] || { [ "$(date +%-H)" -ge "$BACKUP_HOUR" ] && [ "$(cat .last-daily 2>/dev/null)" != "$today" ]; }; then
        if make_backup; then echo "$today" > .last-daily; else echo "Backup failed; trying again in 10 minutes" >&2; fi
      fi
      sleep 600 & wait $!
    done
    ;;
  now) make_backup ;;
  list) for b in $(ls -1d 20*-* 2>/dev/null | sort); do du -sh "$b"; done ;;
  check)
    pick "${2:-}"
    tar -tzf "$name/uploads.tar.gz" > /dev/null
    dropdb --if-exists erplms_check && createdb erplms_check
    pg_restore --exit-on-error --no-owner --dbname=erplms_check "$name/database.dump"
    count() { psql -d "$1" -Atc 'select (select count(*) from "School")||$$ schools, $$||(select count(*) from "Student")||$$ students, $$||(select count(*) from users)||$$ accounts$$'; }
    echo "Backup $name opens: $(count erplms_check)"
    echo "In use now: $(count erplms)"
    dropdb erplms_check
    ;;
  restore)
    [ -n "${2:-}" ] || { echo "Say which backup: backup restore <name>. See: backup list" >&2; exit 1; }
    pick "$2"
    if nc -z -w 2 api 3000 2>/dev/null || [ "$(psql -d postgres -Atc "select count(*) from pg_stat_activity where datname = 'erplms'")" != 0 ]; then
      echo "The app is still running. Stop it first: docker compose stop web api backup" >&2
      exit 1
    fi
    stamp=$(date +%Y%m%d%H%M%S)
    createdb "erplms_new_$stamp"
    pg_restore --exit-on-error --no-owner --dbname="erplms_new_$stamp" "$name/database.dump"
    # Files are added back over the present ones; nothing newer is removed.
    tar -xzf "$name/uploads.tar.gz" -C /uploads
    psql -d postgres -v ON_ERROR_STOP=1 -q --single-transaction \
      -c "ALTER DATABASE erplms RENAME TO erplms_before_$stamp" \
      -c "ALTER DATABASE erplms_new_$stamp RENAME TO erplms"
    echo "Restored $name. The data from before is kept as erplms_before_$stamp."
    echo "Start the app again: docker compose up -d"
    ;;
  healthy)
    [ ! -f .copy-failed ] && [ -n "$(find . -maxdepth 1 -type d -name '20*' -mmin -1560 | head -n 1)" ]
    ;;
  *) echo "Unknown command: $1" >&2; exit 1 ;;
esac
