"""Start copyparty directly, without a shell or imports from writable folders."""
import ctypes
import os
import re
import sys
from pathlib import Path


def main():
    # Apply no_new_privs after Docker's initial exec and profile transition.
    # Linux inherits this irreversible flag through exec and fork.
    pr_set_no_new_privs = 38
    libc = ctypes.CDLL(None, use_errno=True)
    if libc.prctl(pr_set_no_new_privs, 1, 0, 0, 0) != 0:
        raise OSError(ctypes.get_errno(), "Cannot enforce no_new_privs")

    os.umask(0o077)
    for folder in ("/w", "/cfg"):
        if not os.access(folder, os.W_OK | os.X_OK):
            sys.exit(f"Cannot write {folder}. Check PUID, PGID and folder ownership.")

    env = os.environ
    password = env.pop("PASSWORD", "")
    args = [sys.executable, "-I", "-m", "copyparty"]
    if env["ACCESS"] == "open":
        if password:
            sys.exit("Set ACCESS=password or clear PASSWORD.")
        who = "*"
    elif env["ACCESS"] == "password":
        if not re.fullmatch(r"[a-zA-Z0-9_-]{12,}", password):
            sys.exit("PASSWORD needs 12 or more letters, digits, underscores or hyphens.")
        who = "home"
        Path("/tmp/login.conf").write_text(f"[accounts]\n  home: {password}\n")
        args.extend(["-c", "/tmp/login.conf"])
    else:
        sys.exit("ACCESS must be open or password.")

    volume = f"/w::rwmd,{who}:c,e2ds"
    hours = env["KEEP_HOURS"]
    if not re.fullmatch(r"0|[1-9][0-9]{0,4}", hours):
        sys.exit("KEEP_HOURS must be 0 or 1 to 99999.")
    if hours != "0":
        volume += f":c,lifetime={int(hours) * 3600}"

    args.extend([
        "-i", env["BIND_IP"], "-p", env["PORT"], "--ipa", env["LAN_CIDR"],
        "--favico", "", "--ufavico", "/.cpr/w/matrix32.png",
        "--name", "Matrix Transfer", "--hist", "/cfg/history", "--http-only",
        "--no-crt", "-s", "--no-html", "--no-readme", "--no-logues",
        "--unpost", "43200", "--no-dav", "--xvol", "-v", volume,
    ])
    os.execv(sys.executable, args)


if __name__ == "__main__":
    main()
