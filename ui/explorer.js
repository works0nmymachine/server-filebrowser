"use strict";
const $ = (s) => document.querySelector(s);
const el = (tag, text, cls) => {
  const node = document.createElement(tag);
  node.className = cls || "";
  node.textContent = text || "";
  return node;
};
const compact = matchMedia("(max-width: 700px), (pointer: coarse)");
let copying = false,
  statusTimer;
const paths = {
  copy: "M8 8h13v13H8zM15 5V3H3v12h2",
  all: "M3 3h18v18H3zM7 12l3 3 7-7",
  classic: "M4 5h16v14H4zM4 9h16",
  back: "M20 12H4m7-7-7 7 7 7",
  up: "M12 21V3m-7 7 7-7 7 7",
  refresh: "M20 10a8 8 0 1 0-2 8M20 4v6h-6",
  next: "m9 6 6 6-6 6",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6",
  new: "M10 19H3V5h7l2 3h9v4m-5 1v9m-4.5-4.5h9",
  upload: "M12 16V3m-5 5 5-5 5 5M3 15v5h18v-5",
  folder: "M3 19V5h7l2 3h9v11zM12 17v-6m-3 3 3-3 3 3",
  download: "M12 3v13m-5-5 5 5 5-5M3 16v4h18v-4",
  cut: "M9 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0m0 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0M8 8l12 12M8 16 20 4",
  paste: "M8 5H5v16h14V5h-3M8 3h8v4H8z",
  rename: "M4 5h16v14H4zM10 2h4m-2 0v20m-2 0h4",
  delete: "M3 6h18M9 6V3h6v3m-10 0 1 15h12l1-15m-9 4v7m4-7v7",
  list: "M3 6h1m4 0h13M3 12h1m4 0h13M3 18h1m4 0h13",
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  drive: "M2 14l3-9h14l3 9v5H2zm0 0h20m-4 2.5h1",
  open: "M3 18V5h7l2 3h8v3M3 19l3-8h16l-3 8z",
};
function svg(content, box = 24) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  node.setAttribute("viewBox", "0 0 " + box + " " + box);
  node.setAttribute("aria-hidden", "true");
  node.innerHTML = content; // only built-in geometry and palette constants
  return node;
}
function icon(id) {
  return svg(
    '<path stroke="currentColor" fill="none" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" d="' +
      paths[id] +
      '"/>',
  );
}
const types = {
  pdf: ["PDF document", "#d94545", "PDF"],
  docx: ["Word document", "#236bc9", "W"],
  xlsx: ["Excel worksheet", "#16875a", "X"],
  zip: ["ZIP archive", "#99703a", "ZIP"],
  png: ["PNG image", "#128eaa", "IMG"],
  jpg: ["JPEG image", "#128eaa", "IMG"],
  mp4: ["MP4 video", "#8454cc", "▶"],
  mp3: ["MP3 audio", "#cc4277", "♫"],
  pptx: ["Presentation", "#d66530", "P"],
  txt: ["Text document", "#537da4", "TXT"],
};
function art(item = {}) {
  if (!item.name || item.dir)
    return svg(
      '<path fill="#db900f" d="M3 51V13Q3 9 7 9h17l6 6h26q5 0 5 5v31Z"/><rect x="7" y="18" width="50" height="27" rx="3" fill="#fff5df"/><path fill="#ffcc43" d="M2 27q0-4 4-4h22l5-4h25q4 0 4 4l-2 28q0 4-4 4H8q-4 0-4-4Z"/><path fill="#ffb828" d="M4 52 61 29l-1 22q0 4-4 4H8q-4 0-4-3"/>',
      64,
    );
  const [, color, tag] = item.kind;
  return svg(
    '<path d="M12 4h27l13 13v42H12Z" fill="#fafcff" stroke="#99adbf" stroke-width="2"/><path d="M39 4v14h13" fill="#c6d7e8"/><path stroke="#b3c6d8" stroke-width="3" d="M20 23h23M20 30h23"/><rect x="6" y="34" width="40" height="23" rx="4" fill="' +
      color +
      '"/><text x="26" y="51" fill="white" text-anchor="middle" font-family="Arial" font-weight="bold" font-size="' +
      (tag.length > 1 ? 14 : 18) +
      '">' +
      tag +
      "</text>",
    64,
  );
}
const files = $("#files"),
  menu = $("#menu"),
  dialog = $("dialog"),
  search = $("#search");
const encode = encodeURIComponent;
const parent = (p) => p.slice(0, p.lastIndexOf("/", p.length - 2) + 1);
let cwd = "/",
  items = [],
  visible = [],
  selected = [],
  clipboard = [],
  drag = [],
  anchor,
  busy = false;
let sortKey = "name",
  descending = false,
  grid =
    localStorage.griden === undefined
      ? localStorage.view === "grid"
      : localStorage.griden === "1",
  generation = 0;
let collator = new Intl.Collator(undefined, {
  numeric: localStorage.nsort !== "0",
  sensitivity: "base",
});
function message(s, error = false) {
  clearTimeout(statusTimer);
  if (s) statusTimer = setTimeout(() => message(""), error ? 9000 : 3200);
  $("#status").textContent = s;
  $("#status").classList.toggle("error", error);
  $("#status").title = s;
}
async function request(url, options) {
  const r = await fetch(url, options);
  if (!r.ok)
    throw Error(
      r.status === 409
        ? "Name already in use"
        : r.status + " — " + decodeURIComponent(url.split("?")[0]),
    );
  return r;
}
async function listing(path) {
  const data = await (await request(path + "?ls")).json();
  if (!data.perms.includes("read"))
    throw Error("Access denied. Sign in or refresh.");
  function parse(f, dir) {
    const name = decodeURIComponent(f.href.split("?")[0].replace(/\/$/, ""));
    const ext = name.split(".").pop().toLowerCase();
    const kind = dir
      ? ["File folder"]
      : Object.hasOwn(types, ext)
        ? types[ext]
        : ["File", "#5b7aa1", "•"];
    return {
      name,
      dir,
      path: path + encode(name),
      kind,
      type: kind[0],
      size: f.sz,
      date: f.ts,
    };
  }
  return {
    entries: [
      ...data.dirs.map((f) => parse(f, true)),
      ...data.files.map((f) => parse(f, false)),
    ],
    info: data.srvinf,
    account: data.acct,
    perms: data.perms,
    lifetime: data.cfg?.lifetime,
  };
}
function route(path) {
  if (path !== cwd) history.pushState({ folder: true }, "", path);
  load();
}
async function load() {
  const id = ++generation,
    path = location.pathname.replace(/\/?$/, "/");
  try {
    const levels = ["/"];
    for (const part of path.split("/").filter(Boolean))
      levels.push(levels.at(-1) + part + "/");
    const results = await Promise.all(levels.map(listing));
    if (id !== generation) return;
    if (path !== cwd) search.value = "";
    cwd = path;
    selected = [];
    anchor = null;
    items = results.at(-1).entries;
    const tree = $("#tree"),
      bar = $("#path");
    bar.replaceChildren();
    tree.replaceChildren();
    function link(dest, name, root = false) {
      const b = el("button");
      b.append(root ? icon("drive") : art(), el("span", name));
      b.title = name;
      b.onclick = () => route(dest);
      target(b, dest);
      return b;
    }
    const home = link("/", "Transfers", true);
    home.classList.toggle("active", cwd === "/");
    tree.append(home, el("small", "Folders"));
    function branch(i) {
      for (const f of results[i].entries
        .filter((x) => x.dir)
        .sort(compareName)) {
        const dest = f.path + "/",
          b = link(dest, f.name);
        b.style.paddingLeft = 12 + Math.min(i, 5) * 14 + "px";
        b.classList.toggle("active", dest === cwd);
        tree.append(b);
        if (dest === levels[i + 1]) branch(i + 1);
      }
    }
    branch(0);
    levels.forEach((dest, i) => {
      const name = i ? decodeURIComponent(dest.split("/").at(-2)) : "Transfers";
      if (i) bar.append(icon("next"));
      const b = link(dest, name, !i);
      if (i) b.firstChild.remove();
      bar.append(b);
      search.placeholder = "Search " + name;
      document.title = name + " – Matrix Transfer";
    });
    bar.scrollLeft = bar.scrollWidth;
    const server = results.at(-1);
    const account = server.account === "*" ? "Guest (Login)" : server.account;
    $("#account").textContent =
      account +
      " · " +
      server.perms.filter((p) => p !== "get").join(", ") +
      (server.lifetime ? " · " + server.lifetime / 3600 + "h expiry" : "");
    $("#disk").replaceChildren(
      icon("drive"),
      (results[0].info || "")
        .replace(/<[^>]+>/g, "")
        .split("//")
        .at(-1)
        .trim(),
    );
    $("#network").textContent = "Connected";
    $("#network").className = "online ok";
    render();
  } catch (e) {
    if (id !== generation) return;
    $("#network").textContent = "Unavailable";
    $("#network").className = "online";
    message(e.message, true);
    if (path !== cwd) history.replaceState(null, "", cwd);
  }
}
function compareName(a, b) {
  return collator.compare(a.name, b.name);
}
function bytes(n) {
  const fmt = localStorage.fszfmt;
  if (fmt === "0") return String(n);
  if (fmt === "1") return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  if (/^[2-7]c?$/.test(fmt)) {
    const style = Number(fmt[0]),
      base = style >= 6 ? 1000 : 1024;
    const power = Math.min(
      5,
      Math.floor(Math.log(Math.max(1, n)) / Math.log(base)),
    );
    const value = n / base ** power;
    const digits = Math.max(
      0,
      2 - (style % 2) - (value >= 10 ? 1 : 0) - (value >= 100 ? 1 : 0),
    );
    return (
      Number(value.toFixed(digits)) +
      " " +
      (power
        ? "KMGTP"[power - 1] + (style >= 6 ? "B" : style >= 4 ? "i" : "")
        : "B")
    );
  }
  const k = Math.min(4, Math.floor(Math.log(Math.max(1, n)) / Math.log(1024)));
  return (
    Number((n / 1024 ** k).toFixed(1)) + " " + ["B", "KB", "MB", "GB", "TB"][k]
  );
}
function render() {
  document.body.classList.toggle("grid", grid);
  const cols = $("#columns");
  cols.replaceChildren();
  for (const [key, title] of Object.entries({
    name: "Name",
    date: "Date modified",
    type: "Type",
    size: "Size",
  })) {
    const b = el(
      "button",
      title + (key === sortKey ? (descending ? "   ↓" : "   ↑") : ""),
    );
    b.onclick = () => {
      descending = key === sortKey && !descending;
      sortKey = key;
      render();
    };
    cols.append(b);
  }
  visible = items
    .filter((f) => f.name.toLowerCase().includes(search.value.toLowerCase()))
    .sort((a, b) => {
      const x = a[sortKey],
        y = b[sortKey];
      return (
        (localStorage.dir1st !== "0" && b.dir - a.dir) ||
        (descending ? -1 : 1) *
          ((typeof x === "number" ? x - y : collator.compare(x, y)) ||
            compareName(a, b))
      );
    });
  files.replaceChildren();
  for (const f of visible) {
    const row = el("div", "", "line item"),
      name = el("div", "", "name");
    if (localStorage.tooltips !== "0") row.title = f.name;
    name.append(art(f), el("span", f.name));
    row.append(
      name,
      el(
        "div",
        new Date(f.date * 1000).toLocaleString(undefined, {
          ...(localStorage.utctid === "1" ? { timeZone: "UTC" } : {}),
          dateStyle: "short",
          timeStyle: "short",
        }),
        "date",
      ),
      el("div", f.type, "type"),
      el("div", f.dir ? "" : bytes(f.size), "size"),
    );
    const check = el("input", "", "check");
    check.type = "checkbox";
    check.setAttribute("aria-label", "Select " + f.name);
    check.onclick = (e) => e.stopPropagation();
    check.onchange = () => {
      selected = check.checked
        ? selected.concat(f)
        : selected.filter((x) => x !== f);
      update();
    };
    const options = el("button", "•••", "options");
    options.setAttribute("aria-label", "Actions for " + f.name);
    options.onclick = (e) => {
      e.stopPropagation();
      if (!selected.includes(f)) selected = [f];
      update();
      popup(e.clientX, e.clientY, itemActions);
    };
    row.append(check, options);
    row.onclick = (e) => {
      if (compact.matches) {
        if (!selected.length) openItem(f);
        else check.click();
        return;
      }
      if (e.shiftKey && visible.includes(anchor)) {
        const a = visible.indexOf(anchor),
          b = visible.indexOf(f);
        selected = visible.slice(Math.min(a, b), Math.max(a, b) + 1);
      } else {
        selected =
          e.ctrlKey || e.metaKey
            ? selected.includes(f)
              ? selected.filter((x) => x !== f)
              : selected.concat(f)
            : [f];
        anchor = f;
      }
      update();
    };
    row.ondblclick = () => {
      if (!compact.matches) openItem(f);
    };
    row.oncontextmenu = (e) => {
      if (localStorage.rcm_en === "0") return;
      e.preventDefault();
      if (!selected.includes(f)) selected = [f];
      update();
      popup(e.clientX, e.clientY, itemActions);
    };
    row.draggable = true;
    row.ondragstart = (e) => {
      if (!selected.includes(f)) selected = [f];
      update();
      drag = selected.slice();
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", f.name);
    };
    if (f.dir) target(row, f.path + "/");
    files.append(row);
  }
  if (!visible.length) {
    const empty = el(
      "div",
      items.length ? "No matching items" : "This folder is empty",
      "empty",
    );
    empty.prepend(art());
    files.append(empty);
  }
  $("#count").textContent =
    visible.length + (visible.length === 1 ? " item" : " items");
  update();
}
function update() {
  [...files.querySelectorAll(".item")].forEach((row, i) => {
    row.querySelector(".check").checked = selected.includes(visible[i]);
    row.classList.toggle("selected", selected.includes(visible[i]));
    row.classList.toggle(
      "cut",
      !copying && clipboard.some((f) => f.path === visible[i].path),
    );
  });
  $("#selection").textContent = selected.length
    ? selected.length +
      " selected" +
      (selected.some((f) => f.dir)
        ? ""
        : " · " + bytes(selected.reduce((n, f) => n + f.size, 0)))
    : "";
  const disabled = {
    back: !history.state?.folder,
    up: cwd === "/",
    rename: selected.length !== 1,
    delete: !selected.length,
    cut: !selected.length,
    copy: !selected.length,
    download: !selected.length,
    paste: !clipboard.length,
  };
  for (const b of document.querySelectorAll("[data-act]")) {
    const a = b.dataset.act;
    b.disabled = !!disabled[a] || busy;
    b.classList.toggle("active", a === "grid" ? grid : a === "list" && !grid);
  }
}
function promptUser(title, description, ok, value) {
  const field = $("dialog input"),
    submit = $("dialog .primary");
  $("h2").textContent = title;
  $("dialog p").textContent = description;
  field.hidden = field.disabled = value === undefined;
  field.value = value || "";
  submit.textContent = ok;
  submit.classList.toggle("danger", ok === "Delete");
  return new Promise((resolve) => {
    dialog.onclose = () => resolve(null);
    $("dialog form").onsubmit = (e) => {
      e.preventDefault();
      resolve(field.disabled ? true : field.value);
      dialog.close();
    };
    $("dialog button").onclick = () => dialog.close();
    dialog.showModal();
    if (!field.disabled) {
      field.focus();
      field.select();
    }
  });
}
function valid(name) {
  if (!name.trim() || name.startsWith(".") || /[\\/]/.test(name))
    throw Error("Use a visible name without slashes.");
  return encode(name);
}
async function run(fn) {
  if (busy) return;
  busy = true;
  update();
  message("Working…");
  try {
    const result = await fn();
    message(result || "");
  } catch (e) {
    message(e.message, true);
  } finally {
    $("#transfer").hidden = true;
    busy = false;
    await load();
    update();
  }
}
async function mkdir(path, name) {
  valid(name);
  const body = new FormData();
  body.append("act", "mkdir");
  body.append("name", name);
  await request(path, { method: "POST", body });
}
async function move(group, dest, rename, copy = false) {
  const names = new Set((await listing(dest)).entries.map((x) => x.name));
  for (const f of group) {
    const name = rename || f.name;
    if (dest.startsWith(f.path + "/"))
      throw Error("Cannot move a folder inside itself.");
    if (names.has(name)) throw Error("Already exists: " + name);
    valid(name);
  }
  for (const f of group) {
    await request(
      f.path +
        (copy ? "?copy=" : "?move=") +
        encode(decodeURIComponent(dest) + (rename || f.name)),
      { method: "POST" },
    );
    clipboard = clipboard.filter((x) => x.path !== f.path);
  }
  return rename
    ? "Renamed"
    : (copy ? "Copied " : "Moved ") + group.length + " item(s)";
}
function archiveFormat() {
  const formats = new Map([
    ["tar", "tar"],
    ["pax", "tar=pax"],
    ["tgz", "tar=gz"],
    ["txz", "tar=xz"],
    ["zip_dos", "zip=dos"],
    ["zip_crc", "zip=crc"],
  ]);
  return formats.get(localStorage.arc_fmt) || "zip";
}
function download(f) {
  const a = el("a");
  a.href = f.path + (f.dir ? "/?" + archiveFormat() : "?dl");
  a.download = f.dir ? "" : f.name;
  a.click();
}
// Copyparty streams a selection as a single ZIP, without buffering it in JS.
function downloadSelection() {
  if (selected.length === 1) return download(selected[0]);
  const form = el("form");
  form.method = "post";
  form.action = cwd + "?" + archiveFormat();
  form.enctype = "multipart/form-data";
  for (const [name, value] of [
    ["act", "zip"],
    ["files", selected.map((f) => encode(f.name)).join("\n")],
  ]) {
    const input = el("input");
    input.type = "hidden";
    input.name = name;
    input.value = value;
    form.append(input);
  }
  document.body.append(form);
  form.submit();
  form.remove();
}
const preview = $("#preview");
preview.querySelector("button").onclick = () => preview.close();
preview.onclose = () => preview.querySelector("article").replaceChildren();
function openItem(f) {
  if (f.dir) route(f.path + "/");
  else {
    const ext = f.name.split(".").pop().toLowerCase();
    const tag = ["png", "jpg", "jpeg", "webp", "gif", "avif"].includes(ext)
      ? "img"
      : ["mp4", "webm", "m4v"].includes(ext)
        ? "video"
        : ["mp3", "ogg", "wav", "flac", "m4a"].includes(ext)
          ? "audio"
          : null;
    if (!tag || localStorage.dlni === "1") return download(f);
    const media = el(tag);
    media.controls = true;
    media.alt = f.name;
    media.onerror = () =>
      preview
        .querySelector("article")
        .replaceChildren("Preview unavailable for this file.");
    media.src = f.path;
    preview.querySelector("strong").textContent = f.name;
    preview.querySelector("article").replaceChildren(media);
    preview.querySelector(".primary").onclick = () => download(f);
    preview.showModal();
  }
}
const actions = {
  back: () => history.back(),
  up: () => route(parent(cwd)),
  refresh: () => {
    message("");
    load();
  },
  upload: (b) => {
    const r = b.getBoundingClientRect();
    popup(r.left, r.bottom + 4, ["picker", "folder"]);
  },
  picker: () => $("#picker").click(),
  folder: () => $("#folder").click(),
  open: () => openItem(selected[0]),
  download: downloadSelection,
  classic: () => location.assign(cwd + "?classic"),
  all: () => {
    selected = selected.length === visible.length ? [] : visible.slice();
    update();
  },
  copy: () => {
    actions.cut();
    copying = true;
    update();
  },
  grid: () => setView(true),
  list: () => setView(false),
  cut: () => {
    copying = false;
    clipboard = selected.slice();
    if (compact.matches) selected = [];
    update();
    message("Open a folder and choose Paste");
  },
  paste: () => run(() => move(clipboard.slice(), cwd, null, copying)),
  new: async () => {
    const dest = cwd,
      name = await promptUser(
        "New folder",
        "Folder name",
        "Create",
        "New folder",
      );
    if (name) run(() => mkdir(dest, name));
  },
  rename: async () => {
    const f = selected[0],
      dest = cwd,
      name = await promptUser("Rename", "Enter a new name", "Rename", f.name);
    if (name && name !== f.name) run(() => move([f], dest, name));
  },
  delete: async () => {
    const group = selected.slice(),
      label =
        group.length === 1
          ? "“" + group[0].name + "”"
          : group.length + " items";
    const note = group.some((f) => f.dir)
      ? " All files and subfolders inside will also be deleted."
      : "";
    if (
      await promptUser(
        "Delete permanently?",
        "Delete " + label + "?" + note + " This cannot be undone.",
        "Delete",
      )
    ) {
      run(async () => {
        for (const f of group)
          await request(f.path + "?delete", { method: "POST" });
        clipboard = [];
        return "Deleted " + label;
      });
    }
  },
};
function setView(value) {
  grid = value;
  localStorage.griden = value ? "1" : "0";
  localStorage.view = value ? "grid" : "list";
  render();
}
const itemActions = [
  "open",
  "download",
  "copy",
  "cut",
  "paste",
  "rename",
  "delete",
];
$("#more").onclick = (e) => {
  const rect = e.currentTarget.getBoundingClientRect();
  popup(rect.right, rect.bottom, [
    "all",
    "copy",
    "cut",
    "paste",
    "rename",
    "delete",
    "classic",
  ]);
};
function popup(x, y, keys) {
  menu.replaceChildren();
  for (const a of keys) {
    const label =
      {
        classic: "Classic copyparty",
        all:
          visible.length && selected.length === visible.length
            ? "Deselect all"
            : "Select all",
        picker: "Upload files",
        folder: "Upload folder",
        open: "Open",
      }[a] || $('[data-act="' + a + '"]').textContent;
    const b = el("button", label);
    b.prepend(icon(a === "picker" ? "upload" : a));
    b.disabled =
      busy ||
      (a === "open" && selected.length !== 1) ||
      $('[data-act="' + a + '"]')?.disabled;
    const into =
      a === "paste" &&
      keys.includes("open") &&
      selected.length === 1 &&
      selected[0].dir;
    if (into) b.lastChild.textContent = "Paste into folder";
    b.onclick = () => {
      menu.hidden = true;
      if (into)
        run(() =>
          move(clipboard.slice(), selected[0].path + "/", null, copying),
        );
      else actions[a](b);
    };
    menu.append(b);
  }
  menu.hidden = false;
  menu.style.left = Math.min(x, innerWidth - menu.offsetWidth - 6) + "px";
  menu.style.top = Math.min(y, innerHeight - menu.offsetHeight - 6) + "px";
}
for (const b of document.querySelectorAll("[data-act]")) {
  const a = b.dataset.act;
  b.title = b.title || b.textContent;
  b.prepend(icon(a));
  b.onclick = () => actions[a](b);
}
document.onpointerdown = (e) => {
  if (!menu.contains(e.target)) menu.hidden = true;
};
document.onkeydown = (e) => {
  if (document.body.classList.contains("using-tools")) return;
  if (dialog.open || preview.open || e.target.matches("input,select")) return;
  const key = e.key.toLowerCase(),
    ctrl = e.ctrlKey || e.metaKey;
  if (key === "escape") {
    menu.hidden = true;
    clipboard = [];
    selected = [];
    update();
    message("");
    return;
  }
  if (ctrl && key === "a") {
    e.preventDefault();
    selected = visible.slice();
    update();
    return;
  }
  const a = ctrl
    ? { x: "cut", c: "copy", v: "paste" }[key]
    : { delete: "delete", f2: "rename", backspace: "up" }[key];
  if (a) {
    e.preventDefault();
    $('[data-act="' + a + '"]').click();
  }
  if (key === "enter" && selected.length === 1 && e.target.tagName !== "BUTTON")
    openItem(selected[0]);
};
files.onclick = (e) => {
  if (!e.target.closest(".item")) {
    selected = [];
    update();
  }
};
files.oncontextmenu = (e) => {
  if (localStorage.rcm_en === "0") return;
  if (!e.target.closest(".item")) {
    e.preventDefault();
    popup(e.clientX, e.clientY, ["new", "picker", "folder", "paste"]);
  }
};
search.oninput = () => {
  selected = [];
  render();
};
$("#searchBox").prepend(icon("search"));
$("#drop").prepend(icon("upload"));

window.onpopstate = load;

// Read all batches. Chromium yields at most 100 entries per read.
async function walk(entry, prefix, queue) {
  if (entry.isFile) {
    const file = await new Promise((ok, no) => entry.file(ok, no));
    queue.push({ parts: [...prefix, file.name], file });
    return;
  }
  const parts = [...prefix, entry.name];
  queue.push({ parts });
  const reader = entry.createReader();
  while (true) {
    const batch = await new Promise((ok, no) => reader.readEntries(ok, no));
    if (!batch.length) return;
    for (const child of batch) await walk(child, parts, queue);
  }
}
function send(path, file, progress) {
  return new Promise((ok, no) => {
    const x = new XMLHttpRequest();
    x.open("PUT", path + "?j");
    x.upload.onprogress = (e) => progress(e.loaded);
    x.onerror = () => no(Error("Connection lost during " + file.name));
    x.onload = () =>
      x.status >= 200 && x.status < 300
        ? ok()
        : no(Error("Upload failed: " + file.name + " (" + x.status + ")"));
    x.send(file);
  });
}
async function upload(dest, local, entries = []) {
  const queue = [];
  if (entries.length) {
    for (const entry of entries) await walk(entry, [], queue);
  } else
    for (const file of local)
      queue.push({
        parts: (file.webkitRelativePath || file.name).split("/"),
        file,
      });
  if (!queue.length) throw Error("No files found. Try Upload folder.");
  const existing = new Set((await listing(dest)).entries.map((f) => f.name));
  for (const { parts } of queue) {
    parts.forEach(valid);
    if (existing.has(parts[0]))
      throw Error(
        "Already exists: " + parts[0] + ". Rename it before uploading.",
      );
  }
  const batch = queue.filter((q) => q.file);
  const total = batch.reduce((sum, q) => sum + q.file.size, 0);
  const start = performance.now();
  let completed = 0,
    index = 0;
  $("#transfer").hidden = !batch.length;
  $("#transfer progress").max = Math.max(1, total);
  const created = new Set();
  for (const { parts, file } of queue) {
    let path = dest;
    for (const name of parts.slice(0, file ? -1 : undefined)) {
      const next = path + valid(name) + "/";
      if (!created.has(next)) {
        await mkdir(path, name);
        created.add(next);
      }
      path = next;
    }
    if (file) {
      index++;
      function progress(sent) {
        const done = completed + sent;
        const speed = done / Math.max(0.1, (performance.now() - start) / 1000);
        $("#transfer progress").value = done;
        $("#transfer span").textContent =
          index +
          "/" +
          batch.length +
          " · " +
          bytes(done) +
          " / " +
          bytes(total) +
          " · " +
          bytes(speed) +
          "/s · " +
          file.name;
      }
      progress(0);
      await send(path + valid(file.name), file, progress);
      completed += file.size;
    }
  }
  return "Upload complete";
}
for (const input of [$("#picker"), $("#folder")]) {
  input.onchange = () => {
    const local = Array.from(input.files);
    input.value = "";
    if (local.length) run(() => upload(cwd, local));
  };
}
function clearDrop() {
  document.querySelectorAll(".over").forEach((n) => n.classList.remove("over"));
}
function target(node, path) {
  node.ondragover = (e) => {
    e.preventDefault();
    e.stopPropagation();
    clearDrop();
    node.classList.add("over");
    e.dataTransfer.dropEffect = drag.length ? "move" : "copy";
  };
  node.ondragleave = (e) => {
    if (!node.contains(e.relatedTarget)) node.classList.remove("over");
  };
  node.ondrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    clearDrop();
    const dest = path || cwd;
    if (drag.length) {
      const group = drag;
      drag = [];
      run(() => move(group, dest));
    } else {
      const local = Array.from(e.dataTransfer.files);
      const entries = Array.from(e.dataTransfer.items, (i) =>
        i.webkitGetAsEntry?.(),
      ).filter(Boolean);
      run(() => upload(dest, local, entries));
    }
  };
}
target($("section"));
document.ondragend = () => {
  drag = [];
  clearDrop();
};
document.ondragover = (e) => e.preventDefault();
document.ondrop = (e) => {
  e.preventDefault();
  clearDrop();
};
load();
