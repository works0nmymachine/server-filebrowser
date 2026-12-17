// The bundled copyparty client owns the upload queue, music player, indexed
// search and settings. Keep a single client alive while switching tools.
const ribbon = $("#ribbon");
const workspace = $("#workspace");
const frame = workspace.querySelector("iframe");
const panelHeading = $("#toolTitle strong");
const tools = [
  ["files", "Files", "Return to Explorer", "M3 5h7l2 3h9v12H3zM3 11h18"],
  [
    "search",
    "Search all",
    "Search indexed folders by name, date, path or size",
    paths.search,
  ],
  [
    "unpost",
    "My uploads",
    "Undo recent uploads or cancel unfinished transfers",
    "M3 11a9 9 0 1 1 2 7M3 4v7h7m2-4v6l4 2",
  ],
  [
    "up2k",
    "Resumable",
    "Upload with resume, verification and duplicate search",
    "M7 17H6a5 5 0 0 1 0-10 7 7 0 0 1 13 2 4 4 0 0 1-1 8h-1M12 21V10m-4 4 4-4 4 4",
  ],
  ["bup", "Basic upload", "Upload files using a simple form", paths.upload],
  ["mkdir", "New folder", "Create a folder here", paths.new],
  [
    "new_md",
    "New file",
    "Create a text or Markdown file",
    "M13 3H5v18h14V9zM13 3v6h6M9 15h6m-3-3v6",
  ],
  [
    "msg",
    "Message",
    "Write a message to the server log",
    "M3 4h18v13H9l-6 4zM7 9h10M7 12h6",
  ],
  [
    "player",
    "Player",
    "Audio playback, equalizer and transcoding settings",
    "M9 18V6l11-3v12M9 18a3 3 0 1 1-3-3h3m11 0a3 3 0 1 1-3-3h3",
  ],
  [
    "cfg",
    "Settings",
    "File display, downloads, uploads and preferences",
    "M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10M7 4h4v4H7zM13 10h4v4h-4zM7 16h4v4H7z",
  ],
];
let activeTool = "files",
  frameFolder = "",
  ready = false;
for (const [id, title, hint, d] of tools) {
  paths["tool_" + id] = d;
  const b = el("button", title);
  b.title = hint;
  b.dataset.tool = id;
  b.prepend(icon("tool_" + id));
  b.onclick = () => showTool(id);
  ribbon.append(b);
}
function chooseTab(id) {
  activeTool = id;
  for (const button of ribbon.children) {
    button.setAttribute(
      "aria-pressed",
      button.dataset.tool === id ? "true" : "false",
    );
  }
  workspace.hidden = id === "files";
  document.body.classList.toggle("using-tools", !workspace.hidden);
}
chooseTab("files");
function client() {
  try {
    const w = frame.contentWindow;
    if (
      w.document.documentElement.id === "ht_brw" &&
      typeof w.goto === "function"
    )
      return w;
  } catch {
    /* an external link opened in the document viewer */
  }
}
function currentFolder(w) {
  return w.location.pathname.replace(/\/?$/, "/");
}
function showTool(id) {
  if (id === "files") {
    if (workspace.hidden) return;
    const w = client();
    const path = w ? currentFolder(w) : frameFolder || cwd;
    chooseTab("files");
    collator = new Intl.Collator(undefined, {
      numeric: localStorage.nsort !== "0",
      sensitivity: "base",
    });
    grid =
      localStorage.griden === undefined ? grid : localStorage.griden === "1";
    localStorage.view = grid ? "grid" : "list";
    if (path !== cwd) route(path);
    else load();
    return;
  }
  if (id === "mkdir" && workspace.hidden) {
    if (!busy) actions.new();
    return;
  }
  const w = client();
  if (
    workspace.hidden &&
    ready &&
    w &&
    currentFolder(w) !== cwd &&
    w.up2k?.st?.is_busy
  ) {
    message("A resumable upload is running. Reopening its folder.");
  } else if (!w || !ready || (workspace.hidden && currentFolder(w) !== cwd)) {
    ready = false;
    if (workspace.hidden || !frameFolder) frameFolder = cwd;
    frame.src = frameFolder + "?classic#v=" + id;
  }
  chooseTab(id);
  panelHeading.textContent = tools.find((t) => t[0] === id)[1];
  $("#toolTitle span").textContent = decodeURIComponent(
    ready && w ? currentFolder(w) : frameFolder,
  );
  if (ready && w) activate(w);
}
function activate(w) {
  if (workspace.hidden) return;
  if (!w.document.querySelector("#op_" + activeTool + ".act"))
    w.goto(activeTool);
  w.document.documentElement.dataset.panel = activeTool;
  w.scrollTo(0, 0);
}
function syncPalette() {
  const w = client();
  if (w)
    w.document.documentElement.dataset.palette =
      document.documentElement.dataset.theme;
}
new MutationObserver(syncPalette).observe(document.documentElement, {
  attributes: true,
  attributeFilter: ["data-theme"],
});
frame.onload = () => {
  const w = client();
  ready = !!w;
  if (!w) return;
  frameFolder = currentFolder(w);
  const doc = w.document;
  $("#toolTitle span").textContent = decodeURIComponent(frameFolder);
  const css = doc.createElement("style");
  css.textContent = $("#panelStyle").content.textContent;
  doc.head.append(css);
  doc.querySelector("meta[name=viewport]").content =
    "width=device-width, initial-scale=1";
  syncPalette();
  // Keep the original handlers and localized hover help on the controls.
  if (w.lang === "eng") {
    const labels = {
      tooltips: "Tooltips",
      griden: "Grid view",
      thumbs: "Thumbnails",
      csel: "Ctrl selection",
      dsel: "Drag selection",
      dlni: "Always download",
      ihop: "Follow viewer",
      dotfiles: "Hidden files",
      qdel: "Quick delete",
      dir1st: "Folders first",
      nsort: "Natural sort",
      utctid: "UTC dates",
      ireadme: "Show README",
      idxh: "Open index.html",
      sbars: "Scrollbars",
      ask_up: "Confirm upload",
      u2ts: "Keep dates",
      umod: "Update dates",
      hashw: "Multithread",
      nosubtle: "WebAssembly",
      u2turbo: "Turbo",
      u2tdate: "Check dates",
      flag_en: "One tab",
      u2sort: "A–Z",
      upnag: "Notifications",
      upsfx: "Sound",
      rcm_en: "Enable",
      rcm_db: "Double click",
    };
    for (const [key, label] of Object.entries(labels)) {
      const node = doc.getElementById(key);
      if (node) node.textContent = label;
    }
  }
  activate(w);
  // Follow native navigation, including the player's next-folder action.
  const refreshTitle = () => {
    if (client() === w) {
      frameFolder = currentFolder(w);
      $("#toolTitle span").textContent = decodeURIComponent(frameFolder);
    }
  };
  new w.MutationObserver(refreshTitle).observe(doc.querySelector("#path"), {
    childList: true,
    subtree: true,
  });
};
$("#toolTitle button").onclick = () => showTool("files");
