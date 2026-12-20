#!/usr/bin/env bash
# Verify what the Docker daemon actually mounts, not just the host view.
set -euo pipefail
cd "$(dirname "$(realpath "$0")")"
[[ $EUID -ne 0 && -f .env ]] || { echo "Nieuwe installatieconfiguratie ontbreekt."; exit 1; }
CURRENT=$(awk -F= '$1=="DATA_MOUNT"{print $2}' .env)
HOME_MOUNT="$(realpath -e "$HOME")/.matrix-cloud-data"
SOURCE=$(cd .. && sudo docker compose -f compose.legacy.yaml config --format json | python3 -c 'import json,sys; print(next(v["source"] for v in json.load(sys.stdin)["services"]["transfers"]["volumes"] if v["target"]=="/w"))')
SOURCE=$(realpath -e "$SOURCE")
EXPECTED=$(sudo stat -Lc '%d:%i' "$SOURCE")
sudo docker compose build matrix-cloud
probe() {
    local m="$1"
    MATRIX_MOUNT_OVERRIDE="$m" bash ensure-mount.sh || return 1
    sudo env DATA_MOUNT="$m" docker compose run --rm --no-deps -T --entrypoint python matrix-cloud -c '
import os,sys
s=os.stat("/srv")
expected=sys.argv[1]
flags=os.statvfs("/srv").f_flag
required=os.ST_NOEXEC | os.ST_NOSUID | os.ST_NODEV
assert f"{s.st_dev}:{s.st_ino}"==expected, "Docker sees different directory"
assert flags & required == required, f"Docker mount flags incomplete: {flags}"
print("Docker ziet dezelfde data met noexec,nosuid,nodev")
' "$EXPECTED"
}
if probe "$CURRENT"; then
    echo "De huidige opslagkoppeling werkt in Docker."
    exit 0
fi
echo "Docker kan de huidige koppeling niet veilig gebruiken. Probeer een koppeling in de home-directory."
if [[ "$CURRENT" != "$HOME_MOUNT" ]] && probe "$HOME_MOUNT"; then
    # Change only the known local path after Docker verified the new mount.
    python3 - "$HOME_MOUNT" <<'PY'
import os,pathlib,sys
p=pathlib.Path('.env')
s=p.read_text()
temp=p.with_name('.env.mount-tmp')
fd=os.open(temp,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
with os.fdopen(fd,'w') as f:
    f.write('\n'.join('DATA_MOUNT='+sys.argv[1] if l.startswith('DATA_MOUNT=') else l for l in s.splitlines())+'\n')
os.replace(temp,p)
PY
    echo "Opslagkoppeling voor Docker hersteld: $HOME_MOUNT"
    exit 0
fi
echo "Docker ziet geen veilige opslagkoppeling. Oude File Browser behouden."
echo "Controleer Docker-daemon en context:"
sudo docker context show
sudo docker info --format 'Root={{.DockerRootDir}} Security={{json .SecurityOptions}}'
exit 1
