{
  const R = window.TNRules;
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem('tn_' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('tn_' + k, JSON.stringify(v)); } catch (e) { /* ignore */ } }
  };
  const FIELDS = 'code,product_name,product_name_da,product_name_en,product_name_fr,generic_name,brands,image_front_small_url,ingredients_text,ingredients_text_da,ingredients_text_en,ingredients_tags,additives_tags,categories_tags,labels_tags';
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
          const p = withLocal(code, j.product);
          const origin = { label: s.label, url: `${s.base}/product/${code}`, kind: s.kind };
          addHistory(code, p);
          render(p, origin, code);
          return;
        }
      } catch (e) {
        if (e.name === 'AbortError') { status('Opslaget tog for lang tid. Prøv igen.'); return; }
      }
    }
    status('');
    const stub = withLocal(code, { product_name: 'Ukendt vare (' + code + ')', _missing: true });
    if (stub._local) addHistory(code, stub);
    render(stub, null, code);
  }

  // Ingredienslister fra brugerens egne fotos gemmes på stregkoden – kun på denne telefon.
  function withLocal(code, p) {
    const has = p.ingredients_text_da || p.ingredients_text_en || p.ingredients_text;
    const saved = store.get('ingr', {})[code];
    if (!has && saved) return Object.assign({}, p, { ingredients_text: saved, _local: true });
    return p;
  }
  function saveLocal(code, text) {
    const all = store.get('ingr', {});
    all[code] = text;
    store.set('ingr', all);
  }
  const nameOf = p => p.product_name_da || p.product_name || p.product_name_en || p.product_name_fr || p.generic_name || (p.brands ? p.brands + ' (uden navn)' : 'Ukendt produkt');

  // ---------- visning ----------
  function srcHtml(sources) {
    return sources.map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a>`).join(' · ');
  }
  function findHtml(f) {
    if (f.childEn) {
      return `<div class="find"><p>${esc(f.text)}</p>
        ${f.childDa.map(t => `<p class="kid">${esc(t)}</p>`).join('')}
        <div class="cond">EU's ordlyd: ${f.childEn.map(esc).join(' · ')}</div>
        <details class="more"><summary>Alle EU-betingelser</summary><div class="cond">${esc(f.conditions)}</div></details>
        <div class="src">Kilde: ${srcHtml(f.sources)}</div></div>`;
    }
    return `<div class="find"><p>${esc(f.text)}</p>${f.conditions ? `<div class="cond">${esc(f.conditions)}</div>` : ''}<div class="src">Kilde: ${srcHtml(f.sources)}</div></div>`;
  }
  function section(title, list) {
    return list.length ? `<div class="sec"><h3>${esc(title)}</h3>${list.map(findHtml).join('')}</div>` : '';
  }

  function render(product, origin, code) {
    last = { product, origin, code: code || null };
    const ev = R.evaluate(product, phase, data);
    const name = nameOf(product);
    const ingr = product.ingredients_text_da || product.ingredients_text_en || product.ingredients_text || '';
    const total = ev.phase.length + ev.children.length + ev.cosmetics.length + ev.additives.length;
    const img = product.image_front_small_url && /^https:\/\//.test(product.image_front_small_url)
      ? `<img src="${esc(product.image_front_small_url)}" alt="">` : '';
    const notes = [];
    if (product._missing && !ingr) notes.push('Varen findes ikke i Open Food Facts eller Open Beauty Facts. Tag et billede af ingredienslisten, så tjekker vi den.');
    else if (!ingr) notes.push('Ingredienslisten mangler hos ' + (origin ? origin.label : 'kilden') + '. Tag et billede af den, så tjekker vi den.');
    if (product._local) notes.push('Ingredienslisten er aflæst fra dit eget foto og gemt på denne telefon.');
    if (!ev.meta.cosingLoaded) notes.push('CosIng-data er ikke indlæst, så EU-kosmetikregler er ikke tjekket.');
    $('result').innerHTML = `<article class="card">
      <div class="prod">${img}<div><h2>${esc(name)}</h2><div class="muted">${esc(product.brands || '')}${origin ? ` · <a href="${esc(origin.url)}" target="_blank" rel="noopener">${esc(origin.label)}</a>` : ''}</div>
      <div class="muted">Vist for: ${esc(R.PHASES[phase])}</div></div></div>
      ${section('Råd for din livsfase', ev.phase)}
      ${section('EU-regler om børn i kosmetik', ev.children)}
      ${section('EU-regler for kosmetik', ev.cosmetics)}
      ${section('Tilsætningsstoffer (EFSA-vurdering)', ev.additives)}
      ${total ? '' : '<div class="none">Ingen bemærkninger fra vores kilder.</div>'}
      ${notes.map(n => `<div class="sec muted">${esc(n)}</div>`).join('')}
      ${ingr ? `<details><summary>Ingrediensliste</summary><p class="ingr">${esc(ingr)}</p></details>` : ''}
      ${code ? `<div class="sec"><label class="btn photo" for="ocrInput" style="margin-top:0">${ingr ? 'Ret ingredienslisten med et foto' : 'Tag billede af ingredienslisten'}</label>
        ${origin && !ingr ? `<div class="src" style="margin-top:8px">Hjælp andre: <a href="${esc(origin.url)}" target="_blank" rel="noopener">tilføj ingredienserne hos ${esc(origin.label)}</a></div>` : ''}</div>` : ''}
    </article>`;
    $('result').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ---------- historik ----------
  function addHistory(code, p) {
    const h = store.get('hist', []).filter(x => x.code !== code);
    h.unshift({ code, name: nameOf(p), brand: p.brands || '' });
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
  let lastRead = '';
  function validEan(c) {
    if (!/^\d{8}$|^\d{13}$/.test(c)) return false;
    const d = c.split('').map(Number), last = d.pop();
    const sum = d.reverse().reduce((a, v, i) => a + v * (i % 2 === 0 ? 3 : 1), 0);
    return (10 - sum % 10) % 10 === last;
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
      scanner = new Html5Qrcode('reader', { formatsToSupport: [F.EAN_13, F.EAN_8], verbose: false });
      $('scanBtn').textContent = 'Stop scanning';
      status('Starter kameraet …');
      await scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: (w, h) => ({ width: Math.max(200, Math.min(320, Math.floor((w || 320) * 0.85))), height: Math.max(100, Math.min(160, Math.floor((h || 240) * 0.5))) }) },
        async text => {
          if (!validEan(text)) return;
          if (text !== lastRead) { lastRead = text; return; } // kræv samme kode to gange i træk
          lastRead = '';
          await stopScan(); $('code').value = text; lookup(text);
        }, () => {});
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
      const reader = new Html5Qrcode('reader2', { formatsToSupport: [F.EAN_13, F.EAN_8], verbose: false });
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
    $('corrections').classList.add('hide');
    if (last && last.code) {
      saveLocal(last.code, t);
      const p = Object.assign({}, last.product, { ingredients_text: t, ingredients_text_da: t, ingredients_text_en: '', _local: true });
      addHistory(last.code, p);
      render(p, last.origin, last.code);
    } else {
      render({ product_name: 'Indtastet ingrediensliste', ingredients_text: t }, null, null);
    }
  });

  // ---------- aflæsning af ingrediensliste fra foto (Tesseract, kører på telefonen) ----------
  let ocrWorker = null;
  async function getWorker() {
    if (ocrWorker) return ocrWorker;
    const base = new URL('vendor/tesseract/', location.href).href;
    ocrWorker = await Tesseract.createWorker(['dan', 'eng'], 1, {
      workerPath: base + 'worker.min.js',
      corePath: base + 'core/',
      langPath: base + 'lang',
      gzip: true,
      logger: m => { if (m.status === 'recognizing text') status('Aflæser tekst … ' + Math.round((m.progress || 0) * 100) + ' %'); }
    });
    return ocrWorker;
  }
  // Retter billedets rotation (EXIF) og skalerer til ca. 2200 px. Farver beholdes – test viste, at gråtone/kontrast gav dårligere aflæsning.
  async function prepImage(src) {
    let bmp = src;
    if (!(src instanceof HTMLCanvasElement)) {
      try { bmp = await createImageBitmap(src, { imageOrientation: 'from-image' }); } catch (e) { return src; }
    }
    const scale = Math.min(2.5, 2200 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    const x = c.getContext('2d');
    x.drawImage(bmp, 0, 0, c.width, c.height);
    return c;
  }
  function cleanOcr(t) {
    return String(t)
      .replace(/-\n(?=\p{Ll})/gu, '')
      .replace(/\s*\n\s*/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .replace(/^.*?(ingredien[st]er|ingredients|ingrediensa?|innehåll|innehåller|sammensetning)\s*[:.]?\s*/iu, '')
      .replace(/^(.{20,}?[a-z0-9)\]])\.(\s|$).*$/iu, '$1.')
      .trim();
  }
  // ---------- beskæring ----------
  let cropper = null, cropUrl = null;
  function closeCrop() {
    if (cropper) { cropper.destroy(); cropper = null; }
    if (cropUrl) { URL.revokeObjectURL(cropUrl); cropUrl = null; }
    $('cropModal').classList.add('hide');
    document.body.style.overflow = '';
  }
  $('ocrInput').addEventListener('change', e => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (!window.Cropper) { runOcr(file); return; }
    cropUrl = URL.createObjectURL(file);
    const img = $('cropImg');
    img.onload = () => {
      cropper = new Cropper(img, { viewMode: 1, autoCropArea: 1, dragMode: 'move', background: false, zoomOnWheel: false, checkOrientation: true });
    };
    img.src = cropUrl;
    $('cropModal').classList.remove('hide');
    document.body.style.overflow = 'hidden';
  });
  $('cropCancel').addEventListener('click', closeCrop);
  $('cropOk').addEventListener('click', () => {
    const c = cropper ? cropper.getCroppedCanvas({ maxWidth: 2400, maxHeight: 2400, imageSmoothingQuality: 'high' }) : null;
    closeCrop();
    if (c) runOcr(c);
  });

  // ---------- ordbog til at rette fejllæsninger ----------
  let dict = null;
  async function loadDict() {
    if (dict) return dict;
    try {
      const r = await fetch('data/inci_dict.json', { cache: 'no-cache' });
      if (r.ok) {
        const j = await r.json();
        const byLen = new Map();
        for (const n of j.names) { const k = n.length; if (!byLen.has(k)) byLen.set(k, []); byLen.get(k).push(n); }
        dict = { set: new Set(j.names), byLen };
      }
    } catch (e) { /* ingen ordbog */ }
    return dict;
  }
  function lev(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      let best = i;
      for (let j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (cur[j] < best) best = cur[j];
      }
      if (best > max) return max + 1;
      prev = cur;
    }
    return prev[b.length];
  }
  // Retter kun et ord til et kendt INCI-navn, hvis der er ét klart bedste bud.
  // Retter aldrig HEN TIL et reguleret stof med mere end 1 tegns forskel, så appen ikke opfinder fund.
  function correct(text) {
    if (!dict) return { text, changes: [] };
    const changes = [];
    const parts = text.split(/(,\s*)/);
    for (let i = 0; i < parts.length; i += 2) {
      const raw = parts[i];
      const tail = (raw.match(/[.\s]*$/) || [''])[0];
      const core = raw.slice(0, raw.length - tail.length).trim();
      const up = core.toUpperCase().replace(/\s+/g, ' ');
      if (up.length < 4 || dict.set.has(up) || !/[A-Z]{3}/.test(up)) continue;
      const max = Math.min(3, Math.floor(up.length / 6) + 1);
      let best = null, bestD = max + 1, tie = false;
      for (let L = up.length - max; L <= up.length + max; L++) {
        for (const n of dict.byLen.get(L) || []) {
          const d = lev(up, n, max);
          if (d > max) continue;
          if (d < bestD) { best = n; bestD = d; tie = false; } else if (d === bestD && n !== best && n.replace(/[^A-Z0-9]/g, '') !== best.replace(/[^A-Z0-9]/g, '')) tie = true;
        }
      }
      if (!best || tie || bestD > max) continue;
      const regulated = data.cosing && data.cosing.index[best];
      if (regulated && bestD > 1) continue;
      changes.push({ from: core, to: best });
      parts[i] = best + tail;
    }
    return { text: parts.join(''), changes };
  }

  async function runOcr(img) {
    if (!window.Tesseract) { status('Tekstgenkendelsen kunne ikke indlæses. Skriv ingredienserne i feltet i stedet.'); $('manual').open = true; return; }
    status('Henter tekstgenkendelse … (første gang tager det 10-30 sekunder)');
    try {
      const [w] = await Promise.all([getWorker(), loadDict()]);
      const prepared = await prepImage(img);
      const { data: d } = await w.recognize(prepared);
      const res = correct(cleanOcr(d.text || ''));
      $('manual').open = true;
      $('manualText').value = res.text;
      $('corrections').innerHTML = res.changes.length
        ? '<strong>Rettet efter EU\'s og Open Beauty Facts\' ingrediensnavne:</strong> ' + res.changes.map(c => `${esc(c.from)} → ${esc(c.to)}`).join(' · ')
        : '';
      $('corrections').classList.toggle('hide', !res.changes.length);
      $('manual').scrollIntoView({ behavior: 'smooth', block: 'start' });
      status(res.text ? 'Tjek og ret teksten, og tryk "Tjek ingredienser".' : 'Der blev ikke fundet tekst på billedet. Tag billedet tæt på, skarpt og med godt lys.');
    } catch (err) {
      status('Tekstgenkendelsen fejlede (' + (err && err.message ? err.message : err) + '). Skriv ingredienserne i feltet i stedet.');
      $('manual').open = true;
    }
  }

  renderPhases();
  renderHistory();
  loadData();
}
