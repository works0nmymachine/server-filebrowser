"""Run from the repo root with Python Playwright, Chromium and Docker Compose."""
import os
from zipfile import ZipFile
from datetime import datetime, timezone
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
            page.locator('[data-tool="mkdir"]' if action == "new" else f'[data-act="{action}"]').click()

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
        # Exercise the actual embedded copyparty client in a nested directory.
        expect(page.locator("#logo img")).to_be_visible()
        for link in page.locator('link[rel="icon"]').all():
            icon = page.request.get(url.rstrip("/") + link.get_attribute("href"))
            assert icon.ok and icon.headers["content-type"].startswith("image/")
        def tool(key):
            page.locator(f'[data-tool="{key}"]').click()
            if key != "files":
                expect(panel.locator("#op_" + key)).to_be_visible()

        panel = page.frame_locator("#workspace iframe")
        for key in ["cfg", "search", "unpost", "up2k", "bup", "mkdir", "player", "msg"]:
            tool(key)
        panel.locator("#op_msg input[name=msg]").fill("hello")
        panel.locator("#op_msg input[type=submit]").click()
        expect(panel.locator("#op_msg")).to_contain_text("sent:")
        tool("search")
        query = panel.locator("#srch_namev")
        expect(panel.locator("#wrap")).to_contain_text("nested")
        query.fill("a #1")
        query.press("Enter")
        expect(panel.locator("#wrap")).to_contain_text("a #1.txt")
        tool("cfg")
        panel.locator("#arcfmt_tar").check()
        tool("files")
        row("nested").click()
        with page.expect_download() as tar:
            click("download")
        import tarfile
        assert tarfile.is_tarfile(tar.value.path())
        tool("cfg")
        panel.locator("#arcfmt_zip").check()
        tool("new_md")
        panel.locator("#op_new_md input[name=name]").fill("test-note.md")
        panel.locator("#op_new_md input[type=submit]").click()
        expect(panel.locator("body")).to_contain_text("test-note.md")
        tool("player")
        tool("files")
        expect(row("test-note.md")).to_be_visible()
        page.click("header a")
        expect(page.locator("html")).to_have_id("ht_brw")
        phone = browser.new_page(viewport={"width": 390, "height": 820},
                                 has_touch=True, is_mobile=True, timezone_id="America/New_York")
        phone.set_default_timeout(5000)
        phone.clock.set_fixed_time(datetime(2026, 6, 21, 4, tzinfo=timezone.utc))
        phone.goto(url)
        expect(phone.locator("html")).to_have_attribute("data-theme", "light")
        phone.clock.set_fixed_time(datetime(2026, 12, 21, 4, tzinfo=timezone.utc))
        phone.reload()
        expect(phone.locator("html")).to_have_attribute("data-theme", "dark")
        phone.select_option("#theme", "light")
        phone.reload()
        expect(phone.locator("html")).to_have_attribute("data-theme", "light")
        phone.select_option("#theme", "system")
        phone.emulate_media(color_scheme="dark")
        expect(phone.locator("html")).to_have_attribute("data-theme", "dark")
        phone.tap(".item .name")
        phone.get_by_text("empty", exact=True).last.tap()
        phone.tap(".item .options")
        phone.locator("#menu").get_by_text("Copy", exact=True).tap()
        phone.tap('[data-act="up"]')
        expect(phone.locator(".item .name").first).to_have_text("empty")
        phone.tap("#more")
        phone.locator("#menu").get_by_text("Paste", exact=True).tap()
        expect(phone.locator(".item")).to_have_count(2)
        for checkbox in phone.locator(".check").all():
            checkbox.tap()
        with phone.expect_download() as multi:
            phone.tap('[data-act="download"]')
        with ZipFile(multi.value.path()) as z:
            assert len([n for n in z.namelist() if n.endswith("a #1.txt")]) == 2, z.namelist()
        phone.set_input_files("#picker", Path("docs/details.png").resolve())
        phone.locator(".item .name").filter(has_text="details.png").tap()
        phone.wait_for_function("document.querySelector('#preview img')?.naturalWidth > 0")
        phone.tap("#preview [aria-label='Close preview']")
        phone.tap('[data-tool="cfg"]')
        expect(phone.frame_locator("#workspace iframe").locator("#op_cfg")).to_be_visible()
        phone.tap('[data-tool="files"]')
        for width in (320, 390, 700, 820):
            phone.set_viewport_size({"width":width,"height":800})
            assert phone.evaluate("document.body.scrollWidth <= innerWidth")
            assert phone.evaluate("document.querySelector('.tools').scrollWidth <= innerWidth")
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
                   BIND_IP="127.0.0.1", LAN_CIDR="127.0.0.1/32",
                   TRANSFER_DIR="./transfers", ACCESS="open", PASSWORD="", KEEP_HOURS="0")
        def compose(*args):
            subprocess.run(["docker", "compose", "-p", project, *args], cwd=root,
                           env=env, check=True)

        import socket
        import time
        project = "explorer-test-" + uuid4().hex[:8]
        with socket.socket() as check:
            check.bind(("127.0.0.1", 0))
            port = check.getsockname()[1]
            env["PORT"] = str(port)
        try:
            compose("up", "-d", "--build")
            for _ in range(50):
                try:
                    with socket.create_connection(("127.0.0.1", port)):
                        break
                except OSError:
                    time.sleep(.1)
            exercise(f"http://127.0.0.1:{port}/", source)
        finally:
            compose("down", "--rmi", "local")
