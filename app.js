{
  const R = window.TNRules;
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem('tn_' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('tn_' + k, JSON.stringify(v)); } catch (e) { /* ignore */ } }
  };
  const FIELDS = 'code,product_name,product_name_da,brands,image_front_small_url,ingredients_text,ingredients_text_da,ingredients_text_en,ingredients_tags,additives_tags,categories_tags,labels_tags';
  const SOURCES = [
    { kind: 'food', label: 'Open Food Facts', base: 'https://world.openfoodfacts.org' },
    { kind: 'beauty', label: 'Open Beauty Facts', base: 'https://world.openbeautyfacts.org' }
  ];

  let phase = store.get('phase', 'gravid');
  const data = { cosing: null, additives: null };
  let scanner = null;
  let last = null;

  // ---------- profil ----------
  function renderPhases() {
    $('phases').innerHTML = Object.entries(R.PHASES).map(([k, v]) =>
      `<button type="button" data-p="${k}" aria-pressed="${k === phase}">${esc(v)}</button>`).join('');
  }
  $('phases').addEventListener('click', e => {
    const b = e.target.closest('button[data-p]');
    if (!b) return;
    phase = b.dataset.p;
    store.set('phase', phase);
    renderPhases();
    if (last) render(last.product, last.origin);
  });

  // ---------- data ----------
  async function loadData() {
    const info = [];
    for (const k of ['cosing', 'additives']) {
      try {
        const r = await fetch('data/' + k + '.json', { cache: 'no-cache' });
        if (r.ok) { data[k] = await r.json(); }
      } catch (e) { /* fil mangler */ }
    }
    if (data.cosing) info.push('CosIng: ' + data.cosing.entries.length + ' stoffer');
    else info.push('CosIng-data ikke indlæst');
    if (data.additives) info.push('Tilsætningsstoffer: ' + Object.keys(data.additives).length);
    else info.push('Tilsætningsstof-data ikke indlæst');
    $('dataInfo').textContent = 'Indlæste kilder: ' + info.join(' · ');
  }

  // ---------- opslag ----------
  function status(text) {
    const el = $('status');
    if (!text) { el.classList.add('hide'); return; }
    el.textContent = text;
    el.classList.remove('hide');
  }

  async function lookup(code) {
    code = String(code).replace(/\D/g, '');
    if (code.length < 8) { status('Stregkoden skal være mindst 8 cifre.'); return; }
    status('Slår ' + code + ' op …');
    $('result').innerHTML = '';
    for (const s of SOURCES) {
      try {
        const ctl = new AbortController();
        const t = setTimeout(() => ctl.abort(), 12000);
        const r = await fetch(`${s.base}/api/v2/product/${code}.json?fields=${FIELDS}`, { signal: ctl.signal });
        clearTimeout(t);
        if (!r.ok) continue;
        const j = await r.json();
        if (j && j.status === 1 && j.product) {
          status('');
          const origin = { label: s.label, url: `${s.base}/product/${code}` };
          addHistory(code, j.product);
          render(j.product, origin);
          return;
        }
      } catch (e) {
        if (e.name === 'AbortError') { status('Opslaget tog for lang tid. Prøv igen.'); return; }
      }
    }
    status('Produktet ' + code + ' findes ikke i Open Food Facts eller Open Beauty Facts endnu. Indsæt ingredienslisten herunder i stedet.');
    $('manual').open = true;
  }

  // ---------- visning ----------
  function srcHtml(sources) {
    return sources.map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a>`).join(' · ');
  }
  function findHtml(f) {
    return `<div class="find"><p>${esc(f.text)}</p>${f.conditions ? `<div class="cond">${esc(f.conditions)}</div>` : ''}<div class="src">Kilde: ${srcHtml(f.sources)}</div></div>`;
  }
  function section(title, list) {
    return list.length ? `<div class="sec"><h3>${esc(title)}</h3>${list.map(findHtml).join('')}</div>` : '';
  }

  function render(product, origin) {
    last = { product, origin };
    const ev = R.evaluate(product, phase, data);
    const name = product.product_name_da || product.product_name || 'Ukendt produkt';
    const ingr = product.ingredients_text_da || product.ingredients_text_en || product.ingredients_text || '';
    const total = ev.phase.length + ev.cosmetics.length + ev.additives.length;
    const img = product.image_front_small_url && /^https:\/\//.test(product.image_front_small_url)
      ? `<img src="${esc(product.image_front_small_url)}" alt="">` : '';
    const notes = [];
    if (!ingr) notes.push('Ingredienslisten mangler for dette produkt, så kun kategori-baserede råd kan vises.');
    if (!ev.meta.cosingLoaded) notes.push('CosIng-data er ikke indlæst, så EU-kosmetikregler er ikke tjekket.');
    $('result').innerHTML = `<article class="card">
      <div class="prod">${img}<div><h2>${esc(name)}</h2><div class="muted">${esc(product.brands || '')}${origin ? ` · <a href="${esc(origin.url)}" target="_blank" rel="noopener">${esc(origin.label)}</a>` : ''}</div>
      <div class="muted">Vist for: ${esc(R.PHASES[phase])}</div></div></div>
      ${section('Råd for din livsfase', ev.phase)}
      ${section('EU-regler for kosmetik', ev.cosmetics)}
      ${section('Tilsætningsstoffer (EFSA-vurdering)', ev.additives)}
      ${total ? '' : '<div class="none">Ingen bemærkninger fra vores kilder.</div>'}
      ${notes.map(n => `<div class="sec muted">${esc(n)}</div>`).join('')}
      ${ingr ? `<details><summary>Ingrediensliste</summary><p class="ingr">${esc(ingr)}</p></details>` : ''}
    </article>`;
    $('result').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ---------- historik ----------
  function addHistory(code, p) {
    const h = store.get('hist', []).filter(x => x.code !== code);
    h.unshift({ code, name: p.product_name_da || p.product_name || code, brand: p.brands || '' });
    store.set('hist', h.slice(0, 10));
    renderHistory();
  }
  function renderHistory() {
    const h = store.get('hist', []);
    $('histTitle').classList.toggle('hide', !h.length);
    $('hist').innerHTML = h.map(x => `<li><button type="button" data-code="${esc(x.code)}">${esc(x.name)} <span class="muted">${esc(x.brand)}</span></button></li>`).join('');
  }
  $('hist').addEventListener('click', e => {
    const b = e.target.closest('button[data-code]');
    if (b) lookup(b.dataset.code);
  });

  // ---------- scanner ----------
  async function stopScan() {
    if (scanner) { try { await scanner.stop(); } catch (e) { /* ignore */ } try { scanner.clear(); } catch (e) { /* ignore */ } }
    scanner = null;
    $('reader').innerHTML = '';
    $('reader').classList.remove('on');
    $('scanBtn').textContent = 'Scan stregkode';
  }
  function camProblem() {
    if (!window.isSecureContext) return 'Siden er ikke åbnet via https.';
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return 'Denne browser giver ikke adgang til kameraet (ofte en indbygget browser i en anden app). Åbn linket i Safari eller Chrome.';
    if (!window.Html5Qrcode) return 'Scanner-biblioteket blev ikke indlæst.';
    return '';
  }
  $('scanBtn').addEventListener('click', async () => {
    try {
      if (scanner) { await stopScan(); return; }
      const problem = camProblem();
      if (problem) { status('Kameraet kan ikke startes: ' + problem + ' Brug i stedet "tag et billede af stregkoden".'); return; }
      const F = window.Html5QrcodeSupportedFormats;
      $('reader').classList.add('on');
      scanner = new Html5Qrcode('reader', { formatsToSupport: [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E], verbose: false });
      $('scanBtn').textContent = 'Stop scanning';
      status('Starter kameraet …');
      await scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: (w, h) => ({ width: Math.max(200, Math.min(320, Math.floor((w || 320) * 0.85))), height: Math.max(100, Math.min(160, Math.floor((h || 240) * 0.5))) }) },
        async text => { await stopScan(); $('code').value = text; lookup(text); }, () => {});
      status('Peg kameraet mod stregkoden.');
    } catch (e) {
      await stopScan();
      const m = e && (e.name || e.message) ? [e.name, e.message].filter(Boolean).join(': ') : String(e);
      status('Kameraet kunne ikke startes (' + m + '). Giv browseren adgang til kameraet, eller brug "tag et billede af stregkoden".');
    }
  });

  $('photo').addEventListener('change', async e => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (!window.Html5Qrcode) { status('Scanner-biblioteket blev ikke indlæst.'); return; }
    status('Læser stregkoden på billedet …');
    try {
      await stopScan();
      const F = window.Html5QrcodeSupportedFormats;
      const reader = new Html5Qrcode('reader2', { formatsToSupport: [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E], verbose: false });
      const text = await reader.scanFile(file, false);
      $('code').value = text;
      lookup(text);
    } catch (err) {
      status('Kunne ikke finde en stregkode på billedet. Tag billedet tæt på og skarpt, eller indtast tallene under stregkoden.');
    }
  });

  $('codeForm').addEventListener('submit', e => { e.preventDefault(); stopScan(); lookup($('code').value); });
  $('manualBtn').addEventListener('click', () => {
    const t = $('manualText').value.trim();
    if (!t) return;
    status('');
    render({ product_name: 'Indtastet ingrediensliste', ingredients_text: t }, null);
  });

  renderPhases();
  renderHistory();
  loadData();
}
