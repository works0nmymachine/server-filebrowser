#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$(realpath "$0")")"
if [[ $EUID -eq 0 ]]; then echo "Draai als je gewone Matrix gebruiker, zonder sudo."; exit 1; fi
if [[ -e .env || -e state || -e tls ]]; then echo "Installatie bestaat al. Gebruik docker compose up -d --build."; exit 1; fi
command -v docker >/dev/null
command -v openssl >/dev/null
command -v systemd-escape >/dev/null
command -v python3 >/dev/null
sudo docker compose version
# Reuse the running Matrix Transfer project configuration when installed in its repository.
DEFAULT_SOURCE=""
DEFAULT_IP=""
if [[ -f ../compose.legacy.yaml && -f ../.env ]]; then
    defaults=$(cd .. && sudo docker compose -f compose.legacy.yaml config --format json | python3 -c 'import json,sys; s=json.load(sys.stdin)["services"]["transfers"]; print(next(v["source"] for v in s["volumes"] if v["target"]=="/w")); print(s["environment"]["BIND_IP"])') || defaults=""
    if [[ -n "$defaults" ]]; then
        DEFAULT_SOURCE=${defaults%%$'\n'*}
        DEFAULT_IP=${defaults##*$'\n'}
    fi
fi
read -erp "Bestaande File Browser datamap [${DEFAULT_SOURCE:-zelf invullen}]: " SOURCE
SOURCE=${SOURCE:-$DEFAULT_SOURCE}
[[ -n "$SOURCE" ]] || { echo "Datamap ontbreekt"; exit 1; }
SOURCE=$(realpath -e "$SOURCE")
[[ -d "$SOURCE" && "$SOURCE" != / && "$SOURCE" != *" "* && -r "$SOURCE" && -w "$SOURCE" ]] || { echo "Ongeldige map of onvoldoende rechten. Er wordt niets gewijzigd."; exit 1; }
[[ "$SOURCE" != *\$* && "$SOURCE" != *\\* ]] || exit 1
HERE=$(pwd)
[[ "$HERE/" != "$SOURCE/"* && "$SOURCE/" != "$HERE/"* ]] || { echo "Gebruik aparte app- en datamappen."; exit 1; }
if [[ -f ../compose.yaml ]]; then
    PARENT=$(realpath ..)
    [[ "$SOURCE/" != "$PARENT/state/"* && "$SOURCE/" != "$PARENT/.git/"* ]] || { echo "Kies uitsluitend de datamap."; exit 1; }
fi
read -rp "Lokaal IPv4-adres [${DEFAULT_IP:-zelf invullen}]: " LAN_IP
LAN_IP=${LAN_IP:-$DEFAULT_IP}
python3 - "$LAN_IP" <<'PY'
import ipaddress,sys
ip=ipaddress.IPv4Address(sys.argv[1])
assert any(ip in ipaddress.IPv4Network(net) for net in ("192.168.0.0/16","172.16.0.0/12","10.0.0.0/8"))
PY
CIDR=$(ip -o -4 addr show | awk -v ip="$LAN_IP" 'split($4,a,"/") && a[1]==ip {print $4; exit}')
LAN_CIDR=$(python3 - "$CIDR" <<'PYLAN'
import ipaddress,sys
if not sys.argv[1]:sys.exit("Dit IP is niet toegewezen aan de server.")
i=ipaddress.IPv4Interface(sys.argv[1])
assert any(i.network.subnet_of(ipaddress.IPv4Network(net)) for net in ("192.168.0.0/16","172.16.0.0/12","10.0.0.0/8"))
print(i.network)
PYLAN
)
DATA_MOUNT=/srv/matrix-cloud-data
UNIT=$(systemd-escape --path --suffix=mount "$DATA_MOUNT")
if [[ -e "$DATA_MOUNT" || -e "/etc/systemd/system/$UNIT" ]]; then echo "Mount bestaat al. Controleer handmatig."; exit 1; fi
echo "Bron: $SOURCE"
echo "Bind mount: $DATA_MOUNT (noexec,nosuid,nodev)"
echo "HTTPS: https://$LAN_IP:8443"
echo "Open toegang zonder login voor $LAN_CIDR. Iedereen daar kan data wijzigen en wissen."
echo "De oude File Browser blijft actief totdat de overstap is bevestigd."
read -rp "Doorgaan? [ja/N] " answer
[[ "$answer" == ja ]] || exit 1
umask 077
mkdir state tls
openssl req -x509 -newkey rsa:3072 -sha256 -nodes -days 365 -subj "/CN=Matrix Cloud" -addext "subjectAltName=IP:$LAN_IP" -keyout tls/key.pem -out tls/cert.pem
sudo mkdir "$DATA_MOUNT"
printf '[Unit]\nDescription=Matrix Cloud data\nBefore=docker.service\n[Mount]\nWhat=%s\nWhere=%s\nType=none\nOptions=bind,noexec,nosuid,nodev\n[Install]\nWantedBy=local-fs.target\n' "$SOURCE" "$DATA_MOUNT" | sudo tee "/etc/systemd/system/$UNIT" >/dev/null
sudo systemctl daemon-reload
sudo systemctl enable --now "$UNIT"
opts=$(findmnt -rn -o OPTIONS --mountpoint "$DATA_MOUNT")
for flag in noexec nosuid nodev; do
  [[ ",$opts," == *",$flag,"* ]] || { echo "Mount vereist $flag. Container niet gestart."; exit 1; }
done
printf 'APP_UID=%s\nAPP_GID=%s\nLAN_IP=%s\nLAN_CIDR=%s\nDATA_MOUNT=%s\n' "$(id -u)" "$(id -g)" "$LAN_IP" "$LAN_CIDR" "$DATA_MOUNT" > .env
bash repair-docker-mount.sh
sudo docker compose up -d --build --wait
echo "Controleer: sudo docker compose logs --tail=80"
echo "Vertrouw voor toegang eerst het eigen certificaat tls/cert.pem op je apparaat (controleer fingerprint)."
openssl x509 -in tls/cert.pem -noout -fingerprint -sha256
echo "Open https://$LAN_IP:8443. Geen login nodig."
