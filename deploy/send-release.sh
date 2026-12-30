#!/bin/sh
# Run by GitHub Actions: asks every server tagged App=erplms, through SSM, to start a version.
#   send-release.sh <image registry> <commit>
set -eu
script="set -e; cd /opt/erplms; git fetch -q origin main; git show $2:deploy/release.sh > /run/erplms-release.sh; sh /run/erplms-release.sh $1 $2"
id=$(aws ssm send-command \
  --document-name AWS-RunShellScript \
  --targets "Key=tag:App,Values=erplms" \
  --comment "ERPLMS release" \
  --parameters "{\"commands\":[\"$script\"],\"executionTimeout\":[\"1200\"]}" \
  --query Command.CommandId --output text)

ask() { aws ssm list-command-invocations --command-id "$id" --details --output text --query "$1"; }
tries=0
while :; do
  sleep "${WAIT:-10}"
  tries=$((tries + 1))
  states=$(ask 'CommandInvocations[].Status')
  if [ -z "$states" ]; then
    # SSM takes a moment to find the servers; after a minute there are none.
    [ "$tries" -lt 6 ] && continue
    echo "No server found. It must be running, have the role erplms-server and the tag App=erplms." >&2
    exit 1
  fi
  case "$states" in
    *Pending* | *InProgress* | *Delayed* | *Cancelling*) [ "$tries" -lt 140 ] && continue ;;
  esac
  break
done

ask 'CommandInvocations[].CommandPlugins[].Output'
for state in $states; do
  [ "$state" = Success ] || { echo "Release failed: $state" >&2; exit 1; }
done
