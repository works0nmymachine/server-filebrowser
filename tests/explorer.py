"""Run from the repo root with Python Playwright, Chromium and Docker Compose."""
import os
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory
from uuid import uuid4

from playwright.sync_api import sync_playwright, expect


def exercise(url, source):
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        page = browser.new_page()
        page.set_default_timeout(6000)
        page.goto(url)

        def click(action):
            page.locator(f'[data-act="{action}"]').click()

        def submit(value):
            page.fill("dialog input", value)
            page.click("dialog .primary")

        def row(name):
            return page.locator(".item").filter(has_text=name)

        expect(page.locator("#network")).to_have_text("Connected")
        click("new")
        submit("Target")
        expect(row("Target")).to_be_visible()
        page.set_input_files("#folder", source)
        expect(row("Travel plans")).to_be_visible()
        row("Travel plans").drag_to(row("Target"))
        expect(row("Travel plans")).to_have_count(0)
        row("Target").dblclick()
        row("Travel plans").click()
        click("rename")
        submit("Music & film")
        row("Music & film").dblclick()
        row("nested").dblclick()
        with page.expect_download() as dl:
            row("a #1").dblclick()
        assert dl.value.path().read_bytes() == b"transfer check"
        page.locator("#tree button").first.click()
        row("Target").click()
        click("delete")
        page.click("dialog button[type=button]")
        expect(row("Target")).to_be_visible()
        click("delete")
        page.click("dialog .primary")
        expect(row("Target")).to_have_count(0)

        # Send an OS directory drop, including an empty subfolder.
        (source / "empty").mkdir()
        cdp = page.context.new_cdp_session(page)
        data = {"items": [], "files": [str(source)], "dragOperationsMask": 1}
        for event in ["dragEnter", "dragOver", "drop"]:
            cdp.send("Input.dispatchDragEvent", dict(type=event, x=490, y=440, data=data))
        row("Travel plans").dblclick()
        expect(row("empty")).to_be_visible()
        click("grid")
        row("nested").click()
        click("cut")
        row("empty").dblclick()
        click("paste")
        expect(row("nested")).to_be_visible()
        with page.expect_download() as archive:
            row("nested").click()
            click("download")
        assert archive.value.path().read_bytes().startswith(b"PK")
        page.click("header a")
        expect(page.locator("html")).to_have_id("ht_brw")
        browser.close()


if __name__ == "__main__":
    with TemporaryDirectory(dir=Path.cwd()) as temp:
        root = Path(temp).resolve()
        source = root / "Travel plans"
        (source / "nested").mkdir(parents=True)
        (source / "nested/a #1.txt").write_bytes(b"transfer check")
        (root / "transfers").mkdir()
        (root / "state").mkdir()
        for name in ("Dockerfile", ".dockerignore", "start.py", "compose.yaml"):
            shutil.copy(name, root)
        shutil.copytree("ui", root / "ui")
        env = dict(os.environ, PUID=str(os.getuid()), PGID=str(os.getgid()),
                   BIND_IP="127.0.0.1", LAN_CIDR="127.0.0.1/32", PORT="19521",
                   TRANSFER_DIR="./transfers", ACCESS="open", PASSWORD="", KEEP_HOURS="0")
        def compose(*args):
            subprocess.run(["docker", "compose", "-p", project, *args], cwd=root,
                           env=env, check=True)

        import socket
        import time
        project = "explorer-test-" + uuid4().hex[:8]
        with socket.socket() as check:
            check.bind(("127.0.0.1", 19521))
        try:
            compose("up", "-d", "--build")
            for _ in range(50):
                try:
                    with socket.create_connection(("127.0.0.1", 19521)):
                        break
                except OSError:
                    time.sleep(.1)
            exercise("http://127.0.0.1:19521/", source)
        finally:
            compose("down", "--rmi", "local")
