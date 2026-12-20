#!/usr/bin/env bash
# Transition to one local HTTP service, retaining all original data and notes.
set -euo pipefail
cd "$(dirname "$(realpath "$0")")"
if [[ ! -f matrix-cloud/.env ]]; then
    bash matrix-cloud/install.sh
fi
# Existing pre-LAN releases may lack this field.
if ! grep -q '^LAN_CIDR=' matrix-cloud/.env; then
    LAN_IP=$(awk -F= '$1=="LAN_IP"{print $2}' matrix-cloud/.env)
    CIDR=$(ip -o -4 addr show | awk -v ip="$LAN_IP" 'split($4,a,"/") && a[1]==ip {print $4; exit}')
    LAN_CIDR=$(python3 - "$CIDR" <<'PY'
import ipaddress,sys
print(ipaddress.IPv4Interface(sys.argv[1]).network)
PY
)
    printf '\nLAN_CIDR=%s\n' "$LAN_CIDR" >> matrix-cloud/.env
fi
bash matrix-cloud/repair-docker-mount.sh
sudo docker compose build matrix-cloud
# Stop only the old transfer/redirect service to release its HTTP port.
sudo docker compose -f compose.legacy.yaml stop transfers
# Stop any former standalone service. Bind-mounted files/state are preserved.
(cd matrix-cloud && sudo docker compose -p matrix-cloud stop matrix-cloud)
if ! sudo docker compose up -d --build --wait matrix-cloud; then
    echo "Nieuwe HTTP-service kon niet starten. Controleer de logs."
    sudo docker compose logs --tail=80 matrix-cloud
    exit 1
fi
sudo docker compose -f compose.legacy.yaml rm -f transfers
(cd matrix-cloud && sudo docker compose -p matrix-cloud rm -f matrix-cloud)
sudo docker compose ps
echo "Matrix Cloud draait rechtstreeks op HTTP-poort ${PORT:-3923}."
