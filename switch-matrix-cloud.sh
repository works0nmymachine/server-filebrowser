#!/usr/bin/env bash
# One-time transition from legacy service or standalone Matrix Cloud.
set -euo pipefail
cd "$(dirname "$(realpath "$0")")"
if [[ ! -f matrix-cloud/.env ]]; then
    bash matrix-cloud/install.sh
fi
bash matrix-cloud/ensure-mount.sh
# Old releases may not have had a subnet in the app configuration yet.
if ! grep -q '^LAN_CIDR=' matrix-cloud/.env; then
    bash matrix-cloud/update.sh
fi
# Check the two Compose configurations refer to the same LAN before replacing the old service.
python3 - <<'PY'
import pathlib
def env(path):
    d={}
    for l in pathlib.Path(path).read_text().splitlines():
        if '=' in l and not l.startswith('#'):
            k,v=l.split('=',1);d[k]=v.strip("'\"")
    return d
old,new=env('.env'),env('matrix-cloud/.env')
assert old.get('BIND_IP')==new.get('LAN_IP'), 'LAN IP mismatch'
assert old.get('LAN_CIDR')==new.get('LAN_CIDR'), 'LAN subnet mismatch'
PY
# Start/verify new app in standalone project first (old service still runs).
if ! sudo docker compose ps --status running -q matrix-cloud | grep -q .; then
    bash matrix-cloud/update.sh
    # Free only the HTTPS port. The old service on HTTP is still running.
    (cd matrix-cloud && sudo docker compose stop matrix-cloud)
    if ! sudo docker compose up -d --build --wait matrix-cloud; then
        sudo docker compose stop matrix-cloud || true
        (cd matrix-cloud && sudo docker compose up -d --wait matrix-cloud)
        echo "Overstap afgebroken. Oude File Browser behouden."
        exit 1
    fi
fi
# App is running and health check passed; replace only the old service with a redirect.
sudo docker compose up -d --build --wait
sudo docker compose ps
