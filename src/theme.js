import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow, LogicalPosition, LogicalSize } from "@tauri-apps/api/window";

const THEME_KEY = "s3cc-manager-theme";
const VALID_THEMES = new Set(["system","veiga-light","veiga-dark","mean-girls","ea-app","winui-light","winui-dark"]);
const VEIGA_ACCENT = "#7FAD2D";
const MEAN_GIRLS_ACCENT = "#F92F60";
const EA_APP_ACCENT = "#276AFC";
const WINUI_ACCENT_FALLBACK = "#0078D4";
const osDark = window.matchMedia("(prefers-color-scheme: dark)");

let nativeAppearance = {
  mode: null, accent: null,
  accentLight1: null, accentLight2: null, accentLight3: null,
  accentDark1: null, accentDark2: null, accentDark3: null,
  source: "fallback"
};

function parseRgb(color) {
  const value=String(color||"").trim();
  const rgb=value.match(/rgba?\(\s*(\d+)\D+(\d+)\D+(\d+)/i);
  if (rgb) return [Number(rgb[1]),Number(rgb[2]),Number(rgb[3])];
  const hex=value.replace("#","");
  if (/^[0-9a-f]{6}$/i.test(hex)) return [parseInt(hex.slice(0,2),16),parseInt(hex.slice(2,4),16),parseInt(hex.slice(4,6),16)];
  return null;
}
function toRgb(v) { return `rgb(${v.map(n=>Math.max(0,Math.min(255,Math.round(n)))).join(", ")})`; }
function mix(color,target,amount) {
  const a=parseRgb(color), b=parseRgb(target);
  if (!a || !b) return color;
  return toRgb(a.map((v,i)=>v+(b[i]-v)*amount));
}
function alpha(color,a) {
  const v=parseRgb(color);
  return v ? `rgba(${v[0]}, ${v[1]}, ${v[2]}, ${a})` : `rgba(0,120,212,${a})`;
}
function cssAccentProbe() {
  const probe=document.createElement("span");
  probe.style.cssText="position:fixed;left:-9999px;top:-9999px;color:#010203;color:AccentColor;";
  document.body.appendChild(probe);
  const value=getComputedStyle(probe).color;
  probe.remove();
  const rgb=parseRgb(value);
  if (!rgb || (rgb[0]===1 && rgb[1]===2 && rgb[2]===3)) return null;
  return toRgb(rgb);
}
function systemMode() {
  return nativeAppearance.mode==="light" || nativeAppearance.mode==="dark" ? nativeAppearance.mode : (osDark.matches ? "dark" : "light");
}
function systemAccent() { return nativeAppearance.accent || cssAccentProbe() || WINUI_ACCENT_FALLBACK; }
function accentRamp(base,mode,useNative) {
  return {
    base, mode,
    light1:useNative && nativeAppearance.accentLight1 ? nativeAppearance.accentLight1 : mix(base,"#ffffff",.12),
    light2:useNative && nativeAppearance.accentLight2 ? nativeAppearance.accentLight2 : mix(base,"#ffffff",.24),
    light3:useNative && nativeAppearance.accentLight3 ? nativeAppearance.accentLight3 : mix(base,"#ffffff",.42),
    dark1:useNative && nativeAppearance.accentDark1 ? nativeAppearance.accentDark1 : mix(base,"#000000",.12),
    dark2:useNative && nativeAppearance.accentDark2 ? nativeAppearance.accentDark2 : mix(base,"#000000",.24),
    dark3:useNative && nativeAppearance.accentDark3 ? nativeAppearance.accentDark3 : mix(base,"#000000",.38),
  };
}
function resolvedTheme(choice) {
  if (choice==="veiga-light") return accentRamp(VEIGA_ACCENT,"light",false);
  if (choice==="veiga-dark") return accentRamp(VEIGA_ACCENT,"dark",false);
  if (choice==="mean-girls") return accentRamp(MEAN_GIRLS_ACCENT,"light",false);
  if (choice==="ea-app") return accentRamp(EA_APP_ACCENT,"dark",false);
  if (choice==="winui-light") return accentRamp(systemAccent(),"light",true);
  if (choice==="winui-dark") return accentRamp(systemAccent(),"dark",true);
  return accentRamp(systemAccent(),systemMode(),true);
}
function applyAccent(ramp) {
  const root=document.documentElement;
  root.style.setProperty("--accent",ramp.base);
  // RGB channel tokens preserve the original opacity of each UI affordance
  // while following the chosen theme (including the Windows system accent).
  root.style.setProperty("--accent-rgb",(parseRgb(ramp.base) || [127,173,45]).join(", "));
  root.style.setProperty("--accent-dark-rgb",(parseRgb(ramp.dark3) || [67,92,23]).join(", "));
  root.style.setProperty("--accent-light-1",ramp.light1);
  root.style.setProperty("--accent-light-2",ramp.light2);
  root.style.setProperty("--accent-light-3",ramp.light3);
  root.style.setProperty("--accent-dark-1",ramp.dark1);
  root.style.setProperty("--accent-dark-2",ramp.dark2);
  root.style.setProperty("--accent-dark-3",ramp.dark3);
  root.style.setProperty("--accent-low",alpha(ramp.base,ramp.mode==="dark"?.12:.09));
  root.style.setProperty("--accent-outline",alpha(ramp.base,ramp.mode==="dark"?.44:.34));
}
// Each swatch shows the theme's accent and its window surface, split
// diagonally, exactly like the Splitter's theme flyout.
function applyThemeSwatches() {
  const surfaceFor=(choice,mode)=>{
    if (choice==="mean-girls") return "#FEF9FD";
    if (choice==="ea-app") return "#1D2030";
    return mode==="dark" ? "#202020" : "#F3F3F3";
  };
  const palettes=[
    [".system-swatch","system"],
    [".veiga-light-swatch","veiga-light"],
    [".veiga-dark-swatch","veiga-dark"],
    [".mean-girls-swatch","mean-girls"],
    [".ea-app-swatch","ea-app"],
    [".winui-light-swatch","winui-light"],
    [".winui-dark-swatch","winui-dark"],
  ];
  for (const [selector,choice] of palettes) {
    const palette=resolvedTheme(choice);
    const surface=surfaceFor(choice,palette.mode);
    const background=`linear-gradient(135deg, ${palette.base} 0 50%, ${surface} 50% 100%)`;
    document.querySelectorAll(selector).forEach(swatch=>{
      swatch.style.background=background;
      swatch.style.setProperty("--swatch-light",palette.base);
      swatch.style.setProperty("--swatch-dark",surface);
    });
  }
}
function applyTheme(choice,{persist=true}={}) {
  if (!VALID_THEMES.has(choice)) choice="system";
  const resolved=resolvedTheme(choice);
  const root=document.documentElement;
  root.dataset.themeChoice=choice;
  root.dataset.resolvedMode=resolved.mode;
  applyAccent(resolved);
  applyThemeSwatches();
  document.querySelectorAll(".theme-option").forEach(option=>option.setAttribute("aria-checked",String(option.dataset.theme===choice)));
  if (persist) try { localStorage.setItem(THEME_KEY,choice); } catch {}
}
function currentChoice() {
  try {
    const saved=localStorage.getItem(THEME_KEY);
    return VALID_THEMES.has(saved) ? saved : "system";
  } catch { return "system"; }
}
async function refreshNativeAppearance() {
  try {
    const data=await invoke("get_system_appearance");
    if (data && typeof data==="object") nativeAppearance={...nativeAppearance,...data};
  } catch {
    nativeAppearance={...nativeAppearance,mode:null,accent:null,source:"web-fallback"};
  }
  applyTheme(document.documentElement.dataset.themeChoice || currentChoice(),{persist:false});
}

const themeButton=document.getElementById("theme-button");
const themeFlyout=document.getElementById("theme-flyout");
function closeThemeFlyout() {
  themeFlyout?.classList.add("hidden");
  themeButton?.setAttribute("aria-expanded","false");
}
themeButton?.addEventListener("click",event=>{
  event.stopPropagation();
  if (!themeFlyout) return;
  const opening=themeFlyout.classList.contains("hidden");
  themeFlyout.classList.toggle("hidden",!opening);
  themeButton.setAttribute("aria-expanded",String(opening));
});
themeFlyout?.addEventListener("click",event=>event.stopPropagation());
document.querySelectorAll(".theme-option").forEach(option=>option.addEventListener("click",()=>{
  applyTheme(option.dataset.theme || "system");
  closeThemeFlyout();
}));
document.addEventListener("click",closeThemeFlyout);
document.addEventListener("keydown",event=>{ if (event.key==="Escape") closeThemeFlyout(); });
osDark.addEventListener?.("change",()=>{ if ((document.documentElement.dataset.themeChoice || "system")==="system") applyTheme("system",{persist:false}); });

/* Theme and window-control labels follow the interface language (same texts as Splitter/Packer). */
const localizedThemeNames={
  en:["System","Veiga Light","Veiga Dark","Mean Girls","EA App","WinUI Light","WinUI Dark"],
  pt:["Sistema","Veiga Claro","Veiga Escuro","Meninas Malvadas","EA App","WinUI Claro","WinUI Escuro"],
  es:["Sistema","Veiga Claro","Veiga Oscuro","Chicas Malas","EA App","WinUI Claro","WinUI Oscuro"]
};
const themeFootnotes={
  en:"System theme and accent are read from the operating system when supported.",
  pt:"O tema e a cor de destaque do sistema são utilizados quando disponíveis.",
  es:"Se utilizan el tema y el color de acento del sistema cuando están disponibles."
};
const captionLabels={
  en:{minimize:"Minimize",maximize:"Maximize",restore:"Restore down",close:"Close",windowControls:"Window controls"},
  pt:{minimize:"Minimizar",maximize:"Maximizar",restore:"Restaurar tamanho",close:"Fechar",windowControls:"Controles da janela"},
  es:{minimize:"Minimizar",maximize:"Maximizar",restore:"Restaurar tamaño",close:"Cerrar",windowControls:"Controles de ventana"}
};
function currentInterfaceLanguage() {
  const code=document.getElementById("lang-current-code")?.textContent?.trim().toLowerCase() || "en";
  return code.startsWith("pt") ? "pt" : code.startsWith("es") ? "es" : "en";
}
function setControlLabel(id,label) {
  const control=document.getElementById(id);
  if (!control) return;
  control.setAttribute("aria-label",label);
  control.title=label;
}
function isRestoreGlyphShown() {
  return !document.querySelector("#titlebar-maximize .winui-restore-glyph")?.hasAttribute("hidden");
}
function syncThemeLanguage() {
  const lang=currentInterfaceLanguage();
  const captions=captionLabels[lang];
  setControlLabel("titlebar-minimize",captions.minimize);
  setControlLabel("titlebar-close",captions.close);
  setControlLabel("titlebar-maximize",isRestoreGlyphShown()?captions.restore:captions.maximize);
  document.querySelector(".winui-caption-buttons")?.setAttribute("aria-label",captions.windowControls);
  const label="pt"===lang||"es"===lang ? "Tema" : "Theme";
  themeButton?.setAttribute("aria-label",label);
  themeButton?.setAttribute("title",label);
  const themeText=document.getElementById("theme-button-label");
  if (themeText) themeText.textContent=label;
  themeFlyout?.setAttribute("aria-label",label);
  const title=themeFlyout?.querySelector(".theme-flyout-title");
  if (title) title.textContent=label;
  themeFlyout?.querySelectorAll(".theme-option strong").forEach((element,index)=>{
    const name=localizedThemeNames[lang][index];
    if (name) element.textContent=name;
  });
  const footnote=themeFlyout?.querySelector(".theme-flyout-footnote");
  if (footnote) footnote.textContent=themeFootnotes[lang];
}
syncThemeLanguage();
const languageIndicator=document.getElementById("lang-current-code");
if (languageIndicator) {
  new MutationObserver(syncThemeLanguage).observe(languageIndicator,{childList:true,characterData:true,subtree:true});
}

const appWindow=getCurrentWindow();
const maximizeButton=document.getElementById("titlebar-maximize");
async function updateCaptionMaximize() {
  if (!maximizeButton) return;
  try {
    const maximized=await appWindow.isMaximized();
    maximizeButton.querySelector(".winui-maximize-glyph")?.toggleAttribute("hidden",maximized);
    maximizeButton.querySelector(".winui-restore-glyph")?.toggleAttribute("hidden",!maximized);
    const captions=captionLabels[currentInterfaceLanguage()];
    setControlLabel("titlebar-maximize",maximized?captions.restore:captions.maximize);
  } catch { /* Browser preview: the static glyph stays visible. */ }
}
document.getElementById("titlebar-minimize")?.addEventListener("click",()=>appWindow.minimize());
maximizeButton?.addEventListener("click",async()=>{ await appWindow.toggleMaximize(); void updateCaptionMaximize();

/* Small screens: the saved/default size can be taller than the usable screen
   area (768p laptops, 125–150% scaling). Shrink and recenter the window so the
   bottom of the app is never below the taskbar or off-screen. */
async function fitWindowToScreen() {
  try {
    if (await appWindow.isMaximized()) return;
    const margin=12;
    const availWidth=Math.max(320,(window.screen.availWidth||0)-margin*2);
    const availHeight=Math.max(320,(window.screen.availHeight||0)-margin*2);
    if (!window.screen.availWidth || !window.screen.availHeight) return;
    const scale=await appWindow.scaleFactor();
    const outer=await appWindow.outerSize();
    const width=outer.width/scale, height=outer.height/scale;
    if (width<=availWidth && height<=availHeight) return;
    const nextWidth=Math.min(width,availWidth), nextHeight=Math.min(height,availHeight);
    await appWindow.setSize(new LogicalSize(nextWidth,nextHeight));
    const left=(window.screen.availLeft||0)+(window.screen.availWidth-nextWidth)/2;
    const top=(window.screen.availTop||0)+(window.screen.availHeight-nextHeight)/2;
    await appWindow.setPosition(new LogicalPosition(Math.round(left),Math.round(top)));
  } catch { /* Browser preview or missing permission: keep the current size. */ }
}
void fitWindowToScreen(); });
document.getElementById("titlebar-close")?.addEventListener("click",()=>appWindow.close());
appWindow.onResized(()=>{ void updateCaptionMaximize(); }).catch(()=>{});
appWindow.onFocusChanged(({payload})=>{ if (payload) refreshNativeAppearance(); }).catch(()=>{});
void updateCaptionMaximize();

applyTheme(currentChoice(),{persist:false});
refreshNativeAppearance();
