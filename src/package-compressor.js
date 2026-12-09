import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";

const PREFS_KEY = "s3cc-manager-preferences-v1";
const TEXT = {
  en: {
    title: "Compress", intro: "Compress stored resources with the same RefPack compression s3pe and the Splitter use. Already-compressed resources keep their original bytes; originals are never overwritten unless you choose in-place with backup.",
    chooseFiles: "Choose .package(s)", chooseFolder: "Choose Folder", chooseDestination: "Choose Destination",
    compress: "Compress", cancel: "Cancel", files: "Files", destination: "Destination",
    sameFolder: "Same folder, with _compressed suffix", inPlace: "Replace originals in place (creates a .before-compression backup)",
    empty: "Choose one or more .package files, or a folder, to analyze compression.",
    analyzing: "Analyzing…", compressing: "Compressing…", ready: n => `${n} package(s) can be compressed`,
    nothing: "Nothing to compress in the selected package(s).",
    current: "Current", estimated: "After Compression", savings: "Savings",
    resources: (a, b, c) => `${a} resources · ${b} already compressed · ${c} to compress`,
    status: { ready: "Ready", compressed: "Compressed", skipped: "Skipped", failed: "Failed", cancelled: "Cancelled" },
    summary: (c, s, f) => `${c} compressed · ${s} skipped · ${f} failed`,
    openOutput: "Open Output Folder", confirmInPlace: "Replace the original package(s) in place? A .before-compression backup will be created beside each original.",
    progress: (done, total) => `${done} of ${total}`,
  },
  pt: {
    title: "Comprimir", intro: "Comprima resources armazenados com a mesma compressão RefPack do s3pe e do Splitter. Resources já comprimidos mantêm os bytes originais; originais nunca são sobrescritos, salvo se você escolher substituir no local com backup.",
    chooseFiles: "Escolher .package(s)", chooseFolder: "Escolher pasta", chooseDestination: "Escolher destino",
    compress: "Comprimir", cancel: "Cancelar", files: "Arquivos", destination: "Destino",
    sameFolder: "Mesma pasta, com sufixo _compressed", inPlace: "Substituir originais no local (cria backup .before-compression)",
    empty: "Escolha um ou mais arquivos .package, ou uma pasta, para analisar a compressão.",
    analyzing: "Analisando…", compressing: "Comprimindo…", ready: n => `${n} package(s) podem ser comprimidos`,
    nothing: "Nada para comprimir no(s) package(s) selecionado(s).",
    current: "Atual", estimated: "Após comprimir", savings: "Economia",
    resources: (a, b, c) => `${a} resources · ${b} já comprimidos · ${c} para comprimir`,
    status: { ready: "Pronto", compressed: "Comprimido", skipped: "Ignorado", failed: "Falhou", cancelled: "Cancelado" },
    summary: (c, s, f) => `${c} comprimido(s) · ${s} ignorado(s) · ${f} falha(s)`,
    openOutput: "Abrir pasta de saída", confirmInPlace: "Substituir o(s) package(s) original(is) no local? Um backup .before-compression será criado ao lado de cada original.",
    progress: (done, total) => `${done} de ${total}`,
  },
  es: {
    title: "Comprimir", intro: "Comprime resources almacenados con la misma compresión RefPack de s3pe y del Splitter. Los resources ya comprimidos conservan sus bytes originales; los originales nunca se sobrescriben salvo que elijas reemplazar en el lugar con copia de seguridad.",
    chooseFiles: "Elegir .package(s)", chooseFolder: "Elegir carpeta", chooseDestination: "Elegir destino",
    compress: "Comprimir", cancel: "Cancelar", files: "Archivos", destination: "Destino",
    sameFolder: "Misma carpeta, con sufijo _compressed", inPlace: "Reemplazar originales en el lugar (crea copia .before-compression)",
    empty: "Elige uno o más archivos .package, o una carpeta, para analizar la compresión.",
    analyzing: "Analizando…", compressing: "Comprimiendo…", ready: n => `${n} package(s) pueden comprimirse`,
    nothing: "Nada que comprimir en el/los package(s) seleccionado(s).",
    current: "Actual", estimated: "Tras comprimir", savings: "Ahorro",
    resources: (a, b, c) => `${a} resources · ${b} ya comprimidos · ${c} para comprimir`,
    status: { ready: "Listo", compressed: "Comprimido", skipped: "Omitido", failed: "Falló", cancelled: "Cancelado" },
    summary: (c, s, f) => `${c} comprimido(s) · ${s} omitido(s) · ${f} fallo(s)`,
    openOutput: "Abrir carpeta de salida", confirmInPlace: "¿Reemplazar el/los package(s) original(es) en el lugar? Se creará una copia .before-compression junto a cada original.",
    progress: (done, total) => `${done} de ${total}`,
  },
};

function storedLanguage() {
  try {
    const prefs = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}");
    return ["en", "pt", "es"].includes(prefs.language) ? prefs.language : "en";
  } catch { return "en"; }
}
function modsRoot() {
  try {
    const prefs = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}");
    return typeof prefs.folder === "string" && prefs.folder ? prefs.folder : null;
  } catch { return null; }
}

const state = {
  language: storedLanguage(), paths: [], destination: "", inPlace: false,
  busy: false, analysis: null, result: null, progressTimer: 0,
};
const q = (selector) => document.querySelector(selector);
const tr = (key) => TEXT[state.language]?.[key] ?? TEXT.en[key] ?? key;

function formatSize(bytes) {
  const value = Number(bytes || 0);
  if (value >= 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(2)} MB`;
  if (value >= 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${value} B`;
}

function setStatus(message, error = false) {
  const node = q("#package-compressor-state");
  if (!node) return;
  node.textContent = message || "";
  node.className = "scan-state" + (message ? (error ? " error" : " success") : "");
}

function render() {
  q("#package-compressor-title").textContent = tr("title");
  q("#package-compressor-intro").textContent = tr("intro");
  q("#package-compressor-intro").title = tr("intro");
  q("#package-compressor-choose-files span").textContent = tr("chooseFiles");
  q("#package-compressor-choose-folder span").textContent = tr("chooseFolder");
  q("#package-compressor-choose-destination span").textContent = tr("chooseDestination");
  q("#package-compressor-run span").textContent = tr("compress");
  q("#package-compressor-cancel span").textContent = tr("cancel");
  q("#package-compressor-files-label").textContent = tr("files");
  q("#package-compressor-destination-label").textContent = tr("destination");
  q("#package-compressor-inplace-label").textContent = tr("inPlace");
  q("#package-compressor-files-path").textContent = state.paths.length
    ? state.paths.map((path) => path.split(/[\\/]/).pop()).join(" · ") : "—";
  q("#package-compressor-files-path").title = state.paths.join("\n");
  q("#package-compressor-destination-path").textContent =
    state.inPlace ? tr("inPlace") : (state.destination || tr("sameFolder"));
  q("#package-compressor-destination-path").title = state.destination || "";
  q("#package-compressor-choose-destination").disabled = state.busy || state.inPlace;
  const batch = state.result || state.analysis;
  const ready = (state.analysis?.items || []).filter((item) => item.status === "ready").length;
  q("#package-compressor-run").classList.toggle("hidden", !ready || !!state.result);
  q("#package-compressor-run").disabled = state.busy || !ready;
  q("#package-compressor-cancel").classList.toggle("hidden", !state.busy);
  const openOutput = q("#package-compressor-open-output");
  const outputPath = (state.result?.items || []).find((item) => item.outputPath)?.outputPath;
  openOutput.classList.toggle("hidden", !outputPath);
  openOutput.querySelector("span").textContent = tr("openOutput");
  openOutput.onclick = () => {
    const folder = state.destination
      || outputPath.replace(/[\\/][^\\/]*$/, "");
    void invoke("open_directory", { path: folder });
  };

  const root = q("#package-compressor-results");
  root.replaceChildren();
  if (!batch?.items?.length) {
    const empty = document.createElement("div");
    empty.className = "tools-empty";
    empty.textContent = tr("empty");
    root.appendChild(empty);
    return;
  }
  const summary = document.createElement("div");
  summary.className = "package-compressor-summary";
  summary.textContent = state.result
    ? `${tr("summary")(batch.compressed, batch.skipped, batch.failed)} · ${tr("savings")} ${formatSize(batch.totalSavings)}`
    : `${tr("current")} ${formatSize(batch.totalCurrentSize)} · ${tr("estimated")} ${formatSize(batch.totalOutputSize)} · ${tr("savings")} ${formatSize(batch.totalSavings)}`;
  root.appendChild(summary);
  for (const item of batch.items) {
    const row = document.createElement("article");
    row.className = `package-compressor-item status-${item.status}`;
    const main = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = item.fileName;
    name.title = item.path;
    const details = document.createElement("span");
    details.textContent = [
      tr("status")[item.status] || item.status,
      `${formatSize(item.currentSize)} → ${formatSize(item.outputSize)}`,
      `${tr("savings")} ${formatSize(item.savings)}`,
      tr("resources")(item.resourceCount, item.alreadyCompressedResources, item.resourcesToCompress),
    ].join(" · ");
    main.append(name, details);
    row.appendChild(main);
    if (item.outputPath) {
      const output = document.createElement("code");
      output.textContent = item.outputPath;
      row.appendChild(output);
    }
    if (item.backupPath) {
      const backup = document.createElement("code");
      backup.textContent = item.backupPath;
      row.appendChild(backup);
    }
    if (item.message) {
      const message = document.createElement("small");
      message.textContent = item.message;
      row.appendChild(message);
    }
    root.appendChild(row);
  }
}

function startProgress(label) {
  stopProgress();
  state.progressTimer = window.setInterval(async () => {
    try {
      const status = await invoke("get_operation_status", { kind: "package-compression" });
      if (status.running && status.total) {
        setStatus(`${label} ${tr("progress")(status.processed, status.total)}`);
      }
    } catch { /* progress is best-effort */ }
  }, 250);
}
function stopProgress() {
  if (state.progressTimer) window.clearInterval(state.progressTimer);
  state.progressTimer = 0;
}

async function analyze() {
  state.result = null;
  state.analysis = null;
  if (!state.paths.length) { render(); return; }
  state.busy = true;
  setStatus(tr("analyzing"));
  render();
  startProgress(tr("analyzing"));
  try {
    state.analysis = await invoke("analyze_package_compression", { paths: state.paths });
    const ready = state.analysis.items.filter((item) => item.status === "ready").length;
    setStatus(ready ? tr("ready")(ready) : tr("nothing"), !ready);
  } catch (error) {
    setStatus(String(error), true);
  } finally {
    stopProgress();
    state.busy = false;
    render();
  }
}

async function chooseFiles() {
  const selected = await open({
    multiple: true, directory: false, title: tr("chooseFiles"),
    filters: [{ name: "The Sims 3 Package", extensions: ["package"] }],
  });
  if (!selected) return;
  state.paths = Array.isArray(selected) ? selected : [selected];
  await analyze();
}
async function chooseFolder() {
  const selected = await open({ multiple: false, directory: true, title: tr("chooseFolder") });
  if (!selected || Array.isArray(selected)) return;
  state.paths = [selected];
  await analyze();
}
async function chooseDestination() {
  const selected = await open({ multiple: false, directory: true, title: tr("chooseDestination") });
  if (!selected || Array.isArray(selected)) return;
  state.destination = selected;
  render();
}
async function compress() {
  if (state.busy || !state.paths.length) return;
  if (state.inPlace && !window.confirm(tr("confirmInPlace"))) return;
  state.busy = true;
  setStatus(tr("compressing"));
  render();
  startProgress(tr("compressing"));
  try {
    state.result = await invoke("compress_packages", {
      paths: state.paths,
      destinationFolder: state.inPlace ? null : (state.destination || null),
      inPlace: state.inPlace,
      modsRoot: modsRoot(),
    });
    setStatus(tr("summary")(state.result.compressed, state.result.skipped, state.result.failed),
      state.result.failed > 0);
  } catch (error) {
    setStatus(String(error), true);
  } finally {
    stopProgress();
    state.busy = false;
    render();
  }
}

q("#package-compressor-choose-files")?.addEventListener("click", chooseFiles);
q("#package-compressor-choose-folder")?.addEventListener("click", chooseFolder);
q("#package-compressor-choose-destination")?.addEventListener("click", chooseDestination);
q("#package-compressor-run")?.addEventListener("click", compress);
q("#package-compressor-cancel")?.addEventListener("click", () =>
  invoke("cancel_operation", { kind: "package-compression" }));
q("#package-compressor-inplace")?.addEventListener("change", (event) => {
  state.inPlace = Boolean(event.currentTarget.checked);
  render();
});
window.addEventListener("s3cc-language-changed", (event) => {
  state.language = event.detail || "en";
  render();
});
render();
