#!/usr/bin/env bash
# Prepare an Ubuntu installation. No existing service is stopped.
set -euo pipefail
cd "$(dirname "$0")"
umask 077
if [[ -e .env ]]; then
    echo "Existing .env preserved. Edit it directly to change settings." >&2
    exit 1
fi
ip_addr=${1:?Usage: bash configure.sh SERVER_LAN_IP [existing-transfer-directory]}
folder=${2:-"$PWD/transfers"}
if [[ $# -ge 2 && ! -d "$folder" ]]; then
    echo "Existing transfer directory not found" >&2
    exit 1
fi
cidr=$(ip -o -4 addr show | awk -v ip="$ip_addr" 'split($4,a,"/") && a[1]==ip {print $4; exit}')
subnet=$(python3 - "$cidr" <<'PY'
import ipaddress, sys
if not sys.argv[1]:
    sys.exit("LAN address not found on this server")
iface = ipaddress.IPv4Interface(sys.argv[1])
if not any(iface.network.subnet_of(ipaddress.IPv4Network(net)) for net in
           ("192.168.0.0/16", "172.16.0.0/12", "10.0.0.0/8")):
    sys.exit("Choose a private LAN address")
print(iface.network)
PY
)
mkdir -p state "$folder"
folder=$(realpath "$folder")
if [[ ! -w "$folder" || "$folder" == / || "$PWD/" == "$folder/"* ||
      "$folder/" == "$PWD/state/"* || "$folder" == *[\':\$]* || "$folder" == *$'\n'* ]]; then
    echo "Choose a dedicated writable transfer directory" >&2
    exit 1
fi
set -C
cat > .env <<ENV
BIND_IP=$ip_addr
LAN_CIDR=$subnet
PORT=3923
PUID=$(id -u)
PGID=$(id -g)
TRANSFER_DIR='$folder'
ACCESS=open
PASSWORD=
KEEP_HOURS=0
ENV
echo "Prepared http://$ip_addr:3923 for $subnet. Anyone on this subnet can delete files."
docker compose build
