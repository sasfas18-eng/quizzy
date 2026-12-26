// Browsers from before the middle of 2024 do not know light-dark(). They get the same style sheets with the
// colours of the mode in use written out, and again when the mode changes.
export async function plainColours() {
  if (globalThis.CSS?.supports?.('color', 'light-dark(#000,#fff)')) return;
  const links = [...document.querySelectorAll('link[rel=stylesheet]')];
  let css = '';
  try { css = (await Promise.all(links.map(async (l) => (await fetch(l.href)).text()))).join('\n').replaceAll('url(../', 'url('); } catch { return; }
  const root = document.documentElement; const night = matchMedia('(prefers-color-scheme: dark)'); const style = document.createElement('style');
  const paint = () => {
    const mode = root.dataset.mode || root.dataset.theme || ''; const dark = /^(night|dark)$/.test(mode) || (!mode && night.matches);
    style.textContent = css.replace(/light-dark\(([^,()]+),([^,()]+)\)/g, (_, day, dusk) => (dark ? dusk : day));
  };
  paint(); document.head.append(style); for (const l of links) l.disabled = true;
  new MutationObserver(paint).observe(root, { attributes: true, attributeFilter: ['data-mode', 'data-theme'] });
  night.addEventListener?.('change', paint);
}
