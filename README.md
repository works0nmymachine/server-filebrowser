# Matrix Transfer

A Windows Explorer-style browser for a shared transfer folder on an Ubuntu home server. Built on [copyparty](https://github.com/9001/copyparty) 1.20.29. The Docker image adds a browser template, CSS and JavaScript. Copyparty handles the filesystem, HTTP transfers, permissions and login.

![Details view with a folder selected](docs/details.png)

[Large icons](docs/icons.png) · [Right-click menu](docs/menu.png) · [Delete confirmation](docs/delete.png)

## Install on Ubuntu

Use Docker Engine with Compose v2 or newer and a regular account with Docker access. This setup uses Linux host networking. Find your server's LAN address with `ip -br -4 addr`. Substitute your own address below. The setup script derives the local subnet from that address and builds the image.

**Open access gives everyone on the allowed subnet permission to read, upload, rename, move and permanently delete files.** Use a dedicated transfer directory. Keep backups elsewhere. Avoid guest networks, public proxies and router port forwarding. The service uses plain HTTP.

```bash
git clone https://github.com/works0nmymachine/server-filebrowser.git
cd server-filebrowser
bash configure.sh 192.168.1.50
docker compose up -d
```

Open the URL printed by the script from another device on the same subnet. Consider reserving the server IP in DHCP. If UFW is active, allow TCP 3923 only from that subnet. For example, on a /24 network with the example address above, use `sudo ufw allow from 192.168.1.0/24 to 192.168.1.50 port 3923 proto tcp`.

### Switching from an existing copyparty container

Back up any important files first. After cloning, use these commands **instead of** the configure and start commands above. Adjust the example IP and paths. This mounts your existing files directly. The new instance has its own settings, login sessions and database. Stop the old instance before starting the new one on the same port.

```bash
bash configure.sh 192.168.1.50 "$HOME/copyparty/files" &&
docker compose -f "$HOME/copyparty/compose.yaml" stop copyparty &&
docker compose up -d
```

To switch back from this repository's directory, run the following. Both interfaces use the same files, so switching back cannot undo deletes or moves.

```bash
docker compose down
docker compose -f "$HOME/copyparty/compose.yaml" up -d copyparty
```

## Using the browser

- Click to select, double-click to open a folder or download a file. Use Ctrl or Shift to select multiple items. Download a folder to get a ZIP.
- Drag files or entire folders from your computer onto the current folder, a folder row, the sidebar or a breadcrumb. The Upload menu also has file and folder pickers. A folder picker can omit empty folders. Desktop drag and drop preserves them in browsers with directory entry support.
- Drag an existing item to another folder to move it. You can also use Cut and Paste, including Ctrl+X and Ctrl+V. Right-click a destination folder to paste inside it.
- Press F2 to rename. Select a folder and click Delete, press Delete, or right-click and choose Delete. The confirmation covers the entire folder tree. There is no recycle bin.
- Search filters the current folder. Click column headings to sort. The Details and Large icons buttons remember your preference in this browser.
- Choose **Classic copyparty** for resumable uploads and the original tools. Return via the browser Back button. The Explorer uploader sends one file at a time. Avoid duplicate names and hidden files. Interrupted or failed batches may leave partial results. Refresh to see changes made by other users.

![Folder context menu](docs/menu.png)

## Settings and maintenance

The script writes a private local `.env` and creates `state/` for copyparty metadata. The default transfer directory is `transfers/`. The server runs as the configuring user's numeric UID and GID. Ensure that account can write to both directories. Without a configured address, Compose binds to loopback.

Edit `.env` and run `docker compose up -d` to apply changes.

| Setting | Meaning |
| --- | --- |
| BIND_IP, LAN_CIDR, PORT | Server address, allowed client subnet and listening port |
| ACCESS | `open` for no login or `password` for one shared account |
| PASSWORD | Keep empty for open mode. For password mode generate a fresh value with `openssl rand -hex 20`. Use the password at the copyparty prompt. The account is called `home`. |
| TRANSFER_DIR | Dedicated folder mounted at /w |
| KEEP_HOURS | 0 disables automatic deletion. A positive integer enables expiry for tracked uploads and may remove older indexed uploads. |
| PUID, PGID | File owner IDs inside the container |

The password is visible to Docker administrators. Use a trusted network and never reuse a password over HTTP. The UI confirmation does not prevent a client with delete permission from using the API directly.

Check startup with `docker compose logs --tail=40`. Update with `git pull --ff-only && docker compose up -d --build`. The image is pinned because its template location is version-specific.

## Browser test

With Docker, Python Playwright and Chromium installed, run `python3 tests/explorer.py`. It builds a temporary copy with separate data and a loopback listener on port 19521. It exercises folder upload and drop, moves, renaming, download integrity, deletion, cut/paste, ZIP download and access to the original interface.
