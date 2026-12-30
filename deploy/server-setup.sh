#!/bin/sh
# Gets a new Ubuntu server on AWS ready. Run once, as root:
#   server-setup.sh school.example.com you@example.com
# After this, GitHub Actions sends each version.
set -eu
[ $# -eq 2 ] || { echo "Use: server-setup.sh <web address> <your email>" >&2; exit 1; }

command -v docker > /dev/null || curl -fsSL https://get.docker.com | sh
command -v aws > /dev/null || snap install aws-cli --classic

# Spare memory on disk, so a busy moment does not stop the app.
if [ ! -e /swapfile ]; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

[ -d /opt/erplms ] || git clone -q https://github.com/sharmaAbhi001/ERPLMS.git /opt/erplms
[ -e /opt/erplms/deploy/.env ] || sh /opt/erplms/deploy/new-env.sh "$1" "$2"
echo "The server is ready. Now run the workflow in GitHub: Actions > Test and release > Run workflow"
