#!/usr/bin/env bash
# Install fresh or upgrade an existing installation without altering storage.
set -euo pipefail
cd "$(dirname "$(realpath "$0")")"
if [[ ! -f .env ]]; then
    exec bash install.sh
fi
LAN_IP=$(awk -F= '$1=="LAN_IP"{print $2}' .env)
CIDR=$(ip -o -4 addr show | awk -v ip="$LAN_IP" 'split($4,a,"/") && a[1]==ip {print $4; exit}')
LAN_CIDR=$(python3 - "$CIDR" <<'PY'
import ipaddress,sys
if not sys.argv[1]:sys.exit("Het ingestelde IP-adres is niet beschikbaar.")
i=ipaddress.IPv4Interface(sys.argv[1])
assert any(i.network.subnet_of(ipaddress.IPv4Network(net)) for net in ("192.168.0.0/16","172.16.0.0/12","10.0.0.0/8"))
print(i.network)
PY
)
if ! grep -q '^LAN_CIDR=' .env; then
    printf '\nLAN_CIDR=%s\n' "$LAN_CIDR" >> .env
fi
bash repair-docker-mount.sh
sudo docker compose up -d --build --wait
echo "Open https://$LAN_IP:8443. Geen login nodig."
sudo docker compose ps
