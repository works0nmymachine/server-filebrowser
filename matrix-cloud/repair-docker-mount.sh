#!/usr/bin/env bash
# Use the actual data directory already accessible to Docker. Verify inode and
# the mandatory kernel controls inside Docker before changing configuration.
set -euo pipefail
cd "$(dirname "$(realpath "$0")")"
[[ $EUID -ne 0 && -f .env ]] || { echo "Nieuwe installatieconfiguratie ontbreekt."; exit 1; }
CURRENT=$(awk -F= '$1=="DATA_MOUNT"{print $2}' .env)
SOURCE=$(cd .. && sudo docker compose -f compose.legacy.yaml config --format json | python3 -c 'import json,sys; print(next(v["source"] for v in json.load(sys.stdin)["services"]["transfers"]["volumes"] if v["target"]=="/w"))')
SOURCE=$(realpath -e "$SOURCE")
PARENT=$(realpath ..)
[[ -d "$SOURCE" && "$SOURCE" != / && "$PARENT/" != "$SOURCE/"* && "$SOURCE/" != "$PARENT/state/"* && "$SOURCE/" != "$PARENT/.git/"* && "$SOURCE/" != "$PARENT/matrix-cloud/"* && "$SOURCE" =~ ^/[a-zA-Z0-9._/-]+$ ]] || { echo "Ongeldige bronmap."; exit 1; }
EXPECTED=$(sudo stat -Lc '%d:%i' "$SOURCE")
sudo docker compose build matrix-cloud
probe() {
    local m="$1"
    sudo env DATA_MOUNT="$m" docker compose run --rm --no-deps -T --entrypoint python matrix-cloud -c '
import os,sys
from security import lockdown
s=os.stat("/srv")
assert f"{s.st_dev}:{s.st_ino}"==sys.argv[1], "Docker sees different directory"
controls=lockdown()
assert controls["seccomp"] and controls["no_new_privs"]
print("Docker: originele data geverifieerd; execve, execveat en privilegeverhoging geblokkeerd.")
print("Landlock:", controls["landlock"])
print("Extra noexec-mount:", bool(os.statvfs("/srv").f_flag & os.ST_NOEXEC))
' "$EXPECTED"
}
# The old Matrix Transfer source has already been in use through Docker.
# Keep the stronger mount if current config already works and has noexec,
# otherwise use the original folder. No host files are moved or modified.
CANDIDATE="$SOURCE"
DOCKER_ROOT=$(sudo docker info --format '{{.DockerRootDir}}')
if [[ "$DOCKER_ROOT" != /var/snap/docker/* && "$CURRENT" != "$SOURCE" ]] && [[ -d "$CURRENT" ]] && findmnt -rn --mountpoint "$CURRENT" >/dev/null; then
    # Existing secure alias can be reused only when Docker sees its flags.
    if sudo env DATA_MOUNT="$CURRENT" docker compose run --rm --no-deps -T --entrypoint python matrix-cloud -c 'import os,sys; s=os.stat("/srv"); assert f"{s.st_dev}:{s.st_ino}"==sys.argv[1]; assert os.statvfs("/srv").f_flag & os.ST_NOEXEC' "$EXPECTED"; then
        CANDIDATE="$CURRENT"
    fi
fi
if ! probe "$CANDIDATE"; then
    echo "De verplichte uitvoeringblokkade is niet bevestigd. Oude File Browser behouden."
    sudo docker info --format 'Root={{.DockerRootDir}} Security={{json .SecurityOptions}}'
    exit 1
fi
if [[ "$CURRENT" != "$CANDIDATE" ]]; then
    python3 - "$CANDIDATE" <<'PY'
import os,pathlib,sys
p=pathlib.Path('.env')
s=p.read_text()
temp=p.with_name('.env.mount-tmp')
fd=os.open(temp,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
with os.fdopen(fd,'w') as f:
    f.write('\n'.join('DATA_MOUNT='+sys.argv[1] if l.startswith('DATA_MOUNT=') else l for l in s.splitlines())+'\n')
os.replace(temp,p)
PY
fi
echo "Docker-opslag geverifieerd: $CANDIDATE"
