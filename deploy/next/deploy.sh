#!/usr/bin/env bash
# Runs ON the VM: builds the source in $DIR/staging, switches to it, checks it, and puts the old image back if it is bad.
#   APP=lms-next PORT=8080 HEALTH_PATH=/health bash deploy.sh
# Exit: 0 deployed, 1 build failed (running version untouched), 2 rolled back, 3 nothing healthy is running.
set -uo pipefail
: "${APP:?}" "${PORT:?}" "${HEALTH_PATH:?}"
DIR="$HOME/apps/$APP"
log() { echo "[$APP] $*"; }

# Asked from the nginx container over the Docker network, straight to the app: the .NET image has no curl or wget, and
# the public address on port 80 answers 301 to everything, which looks like success.
probe() { sudo docker exec nginx wget -q -T 5 -O /dev/null "http://$APP:$PORT$HEALTH_PATH" 2>/dev/null; }

# Healthy = it answers, and ten seconds later it is still running, has not restarted, and still answers.
healthy() {
  for _ in $(seq 1 45); do
    sleep 2
    probe || continue
    sleep 10
    [ "$(sudo docker inspect -f '{{.State.Running}} {{.RestartCount}}' "$APP" 2>/dev/null)" = "true 0" ] && probe
    return
  done
  return 1
}
up() { (cd "$DIR" && sudo docker compose up -d --force-recreate); }

log "building"
if ! sudo docker build -t "$APP:new" "$DIR/staging"; then
  rm -rf "$DIR/staging"
  log "build failed; the running version is untouched"
  exit 1
fi
rm -rf "$DIR/staging"
sudo docker tag "$APP:latest" "$APP:previous" 2>/dev/null || true
sudo docker tag "$APP:new" "$APP:latest"

if up && healthy; then
  log "healthy"
  sudo docker image prune -f >/dev/null 2>&1 || true
  exit 0
fi

log "NOT healthy; its last lines:"
sudo docker logs --tail 50 "$APP" 2>&1 || true
if ! sudo docker image inspect "$APP:previous" >/dev/null 2>&1; then
  log "first deploy, so there is nothing to go back to"
  exit 3
fi
sudo docker tag "$APP:previous" "$APP:latest"
if up && healthy; then log "rolled back; the previous version is serving"; exit 2; fi
log "the rollback is not healthy either"
exit 3
