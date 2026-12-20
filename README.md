# Matrix Cloud

De nieuwe Matrix Cloud is beschikbaar in deze repository. Voer eenmalig uit:

```bash
cd ~/server-filebrowser
git pull --ff-only
bash switch-matrix-cloud.sh
```

Daarna volstaan `git pull --ff-only` en `docker compose up -d --build` vanuit de hoofdmap. Matrix Cloud draait rechtstreeks op de bestaande HTTP-poort 3923, uitsluitend voor het ingestelde lokale subnet. HTTP versleutelt de data niet. Lees [Matrix Cloud](matrix-cloud/README.md) voor de installatie en veiligheidsinstellingen.

## Vorige versie (legacy)

De onderstaande documentatie betreft de oude Matrix Transfer-interface. Voor die versie moet `docker compose -f compose.legacy.yaml` gebruikt worden. Start deze niet tegelijk met Matrix Cloud op dezelfde poort.

# <img src="ui/matrix.svg" width="36" alt=""> Matrix Transfer

A Windows Explorer-style browser for a shared transfer folder on an Ubuntu home server. Built on [copyparty](https://github.com/9001/copyparty) 1.20.29. The Docker image adds a browser template, CSS and JavaScript. Copyparty handles the filesystem, HTTP transfers, permissions and login.

![Details view with a folder selected](docs/details.png)

[Settings](docs/settings.png) · [Mobile settings](docs/mobile-settings.png) · [Dark mode](docs/dark.png) · [Phone layout](docs/mobile.png) · [Large icons](docs/icons.png) · [Right-click menu](docs/menu.png) · [Delete confirmation](docs/delete.png)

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

## Toolbar

Choose **Files** or the close button to return to Explorer. The other tools use copyparty's bundled client inside a Windows-style panel, sharing your current folder and login. The same toolbar fits in two rows on a phone.

| Button | What it does |
| --- | --- |
| Search all | Search indexed folders by path, name, size, date or advanced query. The Explorer search box still filters just the current folder. |
| My uploads | Remove recent uploads within 12 hours from the same IP address and account, or cancel incomplete uploads. This is separate from ordinary Delete. |
| Resumable | Use up2k for parallel, verified transfers. To resume, select the same files in the same folder again. Keep the tab open during transfers. |
| Basic upload | Send files through a standard form. |
| New folder | Create a directory at the displayed path. |
| New file | Create a text or Markdown file. Include the extension. Save edits before switching tools. |
| Message | Write a message to the server log. Do not send secrets. |
| Player | Configure the media player, playback behavior and equalizer. Playback and conversion depend on codecs and server features. |
| Settings | Configure browsing, language, file sizes, archive type, up2k, keyboard and context menu behavior. |

![Settings in the transfer toolbar](docs/settings.png)

Explorer shares the archive choice, grid selection, standard size formats, folders-first and natural sorting, UTC dates, forced downloads and context menu toggle. Native-only options such as language, advanced selection, upload tuning and player settings apply inside the tool panels and Classic copyparty. The main Explorer theme selector controls the window and panel colors. The server still restricts hidden files, thumbnail generation and active HTML. Client switches cannot grant additional access.

Existing files are indexed at startup. The initial scan may delay uploads on a large share. The index lives in the private state directory. Keep that directory outside the transfer folder.

## Using the browser

- Click to select, double-click to open a folder, preview supported images, video or audio, or download other files. Playback depends on your browser. Use Ctrl or Shift to select multiple items. Download a folder or several selected items to get one archive (ZIP by default).
- Drag files or entire folders from your computer onto the current folder, a folder row, the sidebar or a breadcrumb. The Upload menu also has file and folder pickers. A folder picker can omit empty folders. Desktop drag and drop preserves them in browsers with directory entry support.
- Drag an existing item to another folder to move it. You can also use Cut, Copy and Paste, including Ctrl+X, Ctrl+C and Ctrl+V. Copies stay on the server. Right-click a destination folder to paste inside it.
- Press F2 to rename. Select a folder and click Delete, press Delete, or right-click and choose Delete. The confirmation covers the entire folder tree. There is no recycle bin.
- Search filters the current folder. Click column headings to sort. The Details and Large icons buttons remember your preference in this browser.
- Choose **Classic copyparty** for the original full-page interface. Return via the browser Back button. The Explorer uploader sends one file at a time. Avoid duplicate names and hidden files. Interrupted or failed batches may leave partial results. Refresh to see changes made by other users.

### Appearance and mobile controls

The theme selector defaults to **Auto · Amsterdam**. It estimates local sunrise and sunset in the browser, including summer time, without contacting a weather service or requesting your location. Hover over the selector to see today's times. Choose **Light**, **Dark** or **System** to override it. The choice is saved per browser.

On a phone, tap a name to open it. Use checkboxes for multiple items. Tap the three dots beside an item for its actions. After Copy or Cut, open the destination and choose **Paste** from the toolbar's three dots. The same menu opens Classic copyparty.

The bottom bar shows free space from copyparty, item counts and the size of selected files. Desktop also shows account permissions and any configured upload lifetime. Refresh the folder to update these values. During uploads the progress bar shows the file number, bytes sent and average speed for this batch.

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

With Docker, Python Playwright and Chromium installed, run `python3 tests/explorer.py`. It builds a temporary copy with separate data and a loopback listener on an available port. It exercises folder upload and drop, moves, renaming, download integrity, deletion, cut/paste, ZIP download, mobile controls, theme switching, image preview, the toolbar panels, indexed search, server messages, TAR downloads, Markdown creation, bookmark icons and access to the original interface.
