#!/usr/bin/env bash
# Restore only Matrix Cloud's dedicated bind mount. Never move or delete data.
set -euo pipefail
cd "$(dirname "$(realpath "$0")")"
[[ -f .env && -f ../compose.legacy.yaml ]] || { echo "Installatieconfiguratie ontbreekt."; exit 1; }
[[ $EUID -ne 0 ]] || { echo "Draai als gewone gebruiker."; exit 1; }
DATA_MOUNT=$(awk -F= '$1=="DATA_MOUNT"{print $2}' .env)
DATA_MOUNT=${MATRIX_MOUNT_OVERRIDE:-$DATA_MOUNT}
HOME_MOUNT="$(realpath -e "$HOME")/.matrix-cloud-data"
[[ "$DATA_MOUNT" == /srv/matrix-cloud-data || "$DATA_MOUNT" == "$HOME_MOUNT" ]] || { echo "Onverwachte opslagkoppeling: $DATA_MOUNT"; exit 1; }
SOURCE=$(cd .. && sudo docker compose -f compose.legacy.yaml config --format json | python3 -c 'import json,sys; print(next(v["source"] for v in json.load(sys.stdin)["services"]["transfers"]["volumes"] if v["target"]=="/w"))')
SOURCE=$(realpath -e "$SOURCE")
PARENT=$(realpath ..)
[[ -d "$SOURCE" && "$SOURCE" != / && "$SOURCE/" != "$PARENT/" && "$PARENT/" != "$SOURCE/"* && "$SOURCE/" != "$PARENT/state/"* && "$SOURCE/" != "$PARENT/.git/"* && "$SOURCE/" != "$PARENT/matrix-cloud/"* ]] || { echo "Ongeldige bronmap."; exit 1; }
[[ "$DATA_MOUNT/" != "$SOURCE/"* && "$SOURCE/" != "$DATA_MOUNT/"* ]] || { echo "Mount overlapt de bron."; exit 1; }
# systemd unit syntax: accept only ordinary absolute paths.
[[ "$SOURCE" =~ ^/[a-zA-Z0-9._/-]+$ && "$DATA_MOUNT" =~ ^/[a-zA-Z0-9._/-]+$ ]] || { echo "Datapad vereist handmatige systemd-configuratie."; exit 1; }
UNIT=$(systemd-escape --path --suffix=mount "$DATA_MOUNT")
UNIT_PATH="/etc/systemd/system/$UNIT"
if ! findmnt -rn --mountpoint "$DATA_MOUNT" >/dev/null; then
    [[ ! -L "$DATA_MOUNT" ]] || { echo "Mountpad is een symlink; afgebroken."; exit 1; }
    sudo mkdir -p "$DATA_MOUNT"
    [[ -z "$(sudo find "$DATA_MOUNT" -mindepth 1 -maxdepth 1 -print -quit)" ]] || { echo "Mountpad bevat bestanden; afgebroken om deze niet te verbergen."; exit 1; }
    if sudo test -e "$UNIT_PATH"; then
        sudo grep -Fxq "What=$SOURCE" "$UNIT_PATH" &&
        sudo grep -Fxq "Where=$DATA_MOUNT" "$UNIT_PATH" &&
        sudo grep -Fxq 'Options=bind,noexec,nosuid,nodev' "$UNIT_PATH" || { echo "Bestaande mountconfiguratie wijkt af. Controleer $UNIT_PATH."; exit 1; }
    else
        printf '[Unit]\nDescription=Matrix Cloud data\nBefore=docker.service\n[Mount]\nWhat=%s\nWhere=%s\nType=none\nOptions=bind,noexec,nosuid,nodev\n[Install]\nWantedBy=local-fs.target\n' "$SOURCE" "$DATA_MOUNT" | sudo tee "$UNIT_PATH" >/dev/null
    fi
    sudo systemctl daemon-reload
    sudo systemctl enable --now "$UNIT"
    if ! findmnt -rn --mountpoint "$DATA_MOUNT" >/dev/null; then
        sudo systemctl restart "$UNIT"
    fi
fi
# Confirm the mount really is the same directory, before allowing Docker to start.
findmnt -rn --mountpoint "$DATA_MOUNT" >/dev/null
[[ "$(sudo stat -Lc '%d:%i' "$SOURCE")" == "$(sudo stat -Lc '%d:%i' "$DATA_MOUNT")" ]] || { echo "Mount wijst niet naar de bestaande data. Afgebroken."; exit 1; }
opts=$(findmnt -rn -o OPTIONS --mountpoint "$DATA_MOUNT")
for flag in noexec nosuid nodev; do
    if [[ ",$opts," != *",$flag,"* ]]; then
        sudo mount -o remount,bind,noexec,nosuid,nodev "$DATA_MOUNT"
        opts=$(findmnt -rn -o OPTIONS --mountpoint "$DATA_MOUNT")
        break
    fi
done
for flag in noexec nosuid nodev; do
    [[ ",$opts," == *",$flag,"* ]] || { echo "Beveiligingsoptie ontbreekt: $flag"; exit 1; }
done
echo "Veilige opslagkoppeling gecontroleerd: $SOURCE -> $DATA_MOUNT"
