#!/bin/ash
set -eu
umask 077
fail() { echo "$1" >&2; exit 1; }

for dir in /w /cfg; do
    [ -w "$dir" ] || fail "Cannot write $dir. Check PUID, PGID and folder ownership."
done

case "$ACCESS" in
    open)
        [ -z "$PASSWORD" ] || fail "Set ACCESS=password or clear PASSWORD."
        who='*'
        ;;
    password)
        case "$PASSWORD" in
            ''|*[!A-Za-z0-9_-]*) fail "Use only letters, digits, - and _ for PASSWORD." ;;
        esac
        [ "${#PASSWORD}" -ge 12 ] || fail "Use at least 12 characters for PASSWORD."
        who=home
        printf '[accounts]\n  home: %s\n' "$PASSWORD" > /tmp/login.conf
        set -- -c /tmp/login.conf
        ;;
    *) fail "ACCESS must be open or password." ;;
esac
unset PASSWORD

volume="/w::rwmd,$who:c,e2d"
case "$KEEP_HOURS" in
    0) ;;
    ''|0*|*[!0-9]*|??????*) fail "KEEP_HOURS must be 0 or 1 to 99999." ;;
    *) volume="$volume:c,lifetime=$((KEEP_HOURS * 3600))" ;;
esac

cd /cfg
exec python3 -I -m copyparty "$@" -i "$BIND_IP" -p "$PORT" --ipa "$LAN_CIDR" \
    --name 'Matrix Transfer' --hist /cfg/history --http-only --no-crt \
    -s --no-html --no-readme --no-logues --unpost 0 --no-dav --xvol -v "$volume"
