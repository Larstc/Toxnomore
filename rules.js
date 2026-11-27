// Toxnomore – regler. Appen laver INGEN egne vurderinger:
// hvert fund er en gengivelse af en ekstern kilde med link.
(function (root) {
  'use strict';

  const PHASES = {
    gravid: 'Gravid',
    baby: 'Baby 0-12 mdr.',
    barn: 'Barn 1-3 år',
    ingen: 'Ingen profil'
  };

  const SRC = {
    sundhedGravid: { name: 'sundhed.dk – Kost og graviditet', url: 'https://www.sundhed.dk/borger/patienthaandbogen/graviditet/graviditet-foedsel-barsel/levevis-i-graviditeten/graviditet-og-kost/' },
    sstSundeVaner: { name: 'Sundhedsstyrelsen – Sunde vaner før, under og efter graviditet (2022)', url: 'https://sst.dk/-/media/Udgivelser/2022/Foerste-1000-dage/Sunde_vaner_8_-udgave-2022.ashx' },
    mtLakris: { name: 'Mattilsynet – Gravide bør ikke spise mye lakris', url: 'https://mattilsynet.no/mat-og-drikke/forbrukere/gravide-bor-ikke-spise-mye-lakris' },
    mtIngefaer: { name: 'Mattilsynet – Gravide bør unngå ingefærshots og kosttilskudd med ingefær', url: 'https://mattilsynet.no/mat-og-drikke/forbrukere/rad-og-advarsler-til-gravide/gravide-bor-unnga-ingefaershots-og-kosttilskudd-med-ingefaer' },
    mtGravid: { name: 'Mattilsynet – Råd til gravide (Listeria)', url: 'https://www.mattilsynet.no/mat-og-drikke/forbrukere/gravid' },
    mtRis: { name: 'Mattilsynet – Åtvarar mot risdrikk og riskaker til barn', url: 'https://mattilsynet.no/mat-og-drikke/forbrukere/barn-og-unge/atvarar-mot-risdrikk-og-riskaker-til-barn' },
    kkSmaaboern: { name: 'Københavns Kommune – Særlige hensyn til de mindste børn', url: 'https://bornemenuen.kk.dk/sites/default/files/2025-02/S%C3%A6rligehensyn_sma%CC%8Ab%C3%B8rn_KK.pdf' },
    mtHonning: { name: 'Mattilsynet – Barn under ett år bør ikke spise honning', url: 'https://mattilsynet.no/advarsler' },
    cosing: { name: 'EU-Kommissionen – CosIng (forordning 1223/2009)', url: 'https://ec.europa.eu/growth/tools-databases/cosing/' },
    offAdditives: { name: 'Open Food Facts – EFSA-vurdering af tilsætningsstoffer', url: 'https://world.openfoodfacts.org/additives' }
  };

  // Hjælpere til Open Food Facts-tags (fx "en:honey", "en:rice-drinks").
  function tags(p, field) {
    const t = p && p[field + '_tags'];
    return Array.isArray(t) ? t.map(x => String(x).toLowerCase()) : [];
  }
  function anyTag(p, fields, re) {
    return fields.some(f => tags(p, f).some(t => re.test(t.replace(/^[a-z]{2}:/, ''))));
  }

  // Kostråd. Teksten gengiver kildens råd; den eneste logik er hvilke OFF-tags der matcher varen.
  const FOOD_RULES = [
    {
      id: 'honning', phases: ['baby'],
      match: p => anyTag(p, ['ingredients', 'categories'], /^honeys?$/),
      text: 'Honning bør ikke gives til børn under 1 år.',
      sources: [SRC.kkSmaaboern, SRC.mtHonning]
    },
    {
      id: 'risdrik', phases: ['baby', 'barn'],
      match: p => anyTag(p, ['ingredients', 'categories'], /rice-(drink|milk|cake|cracker|waffle)/),
      text: 'Myndighederne fraråder risdrik og riskiks til børn (uorganisk arsen). Mattilsynet nævner børn under 6 år.',
      sources: [SRC.mtRis]
    },
    {
      id: 'tun', phases: ['baby', 'barn'],
      match: p => anyTag(p, ['ingredients', 'categories'], /(^|-)tunas?($|-)/),
      text: 'Tun og rovfisk anbefales ikke til børn under 3 år (tungmetaller).',
      sources: [SRC.kkSmaaboern]
    },
    {
      id: 'lakrids', phases: ['gravid'],
      match: p => anyTag(p, ['ingredients', 'categories'], /(liquorice|licorice|glycyrrhiz)/),
      text: 'Gravide rådes til at begrænse indtaget af lakrids.',
      sources: [SRC.sundhedGravid, SRC.mtLakris]
    },
    {
      id: 'koffein', phases: ['gravid'],
      match: p => anyTag(p, ['ingredients'], /^(caffeine|coffee)$/) || anyTag(p, ['categories'], /^(coffees|energy-drinks)$/),
      text: 'Gravide rådes til at begrænse koffein – højst 2 kopper kaffe om dagen.',
      sources: [SRC.sstSundeVaner, SRC.sundhedGravid]
    },
    {
      id: 'ingefaer', phases: ['gravid'],
      match: p => anyTag(p, ['ingredients'], /ginger/) && anyTag(p, ['categories'], /(dietary-supplements|shots)/),
      text: 'Gravide rådes til at undlade ingefærshots og kosttilskud med ingefær.',
      sources: [SRC.sundhedGravid, SRC.mtIngefaer]
    },
    {
      id: 'alkohol', phases: ['gravid'],
      match: p => anyTag(p, ['categories'], /^alcoholic-beverages$/),
      text: 'Ingen alkohol under graviditeten.',
      sources: [SRC.sstSundeVaner]
    },
    {
      id: 'raamaelk', phases: ['gravid'],
      match: p => anyTag(p, ['labels', 'ingredients'], /(raw-milk|unpasteuri[sz]ed)/),
      text: 'Gravide rådes til at undgå upasteuriseret mælk og oste lavet heraf (listeria).',
      sources: [SRC.mtGravid]
    },
    {
      id: 'roeget-fisk', phases: ['gravid'],
      match: p => anyTag(p, ['categories'], /(smoked-salmons?|smoked-fish|cold-smoked|gravlax|graved)/),
      text: 'Gravide rådes til at være opmærksomme på koldrøget og gravad fisk (listeria).',
      sources: [SRC.mtGravid]
    }
  ];

  // Ordlister (da/sv/no/en) til ingredienslister uden Open Food Facts-tags, fx fra foto.
  // Kun regler, der bygger på en ingrediens. Regler om produkttype kræver kategorier.
  const TEXT_WORDS = {
    honning: /(^|[^\p{L}])(honning|honung|honey)([^\p{L}]|$)/iu,
    lakrids: /(^|[^\p{L}])(lakrids|lakris|lakrits|liquorice|licorice|glycyrrhiz)/iu,
    koffein: /(^|[^\p{L}])(koffein|caffeine|kaffe|coffee)/iu,
    tun: /(^|[^\p{L}])(tun|tunfisk|tonfisk|tuna)([^\p{L}]|$)/iu
  };

  function eNumbers(text) {
    const out = new Set();
    const re = /(^|[^\p{L}\d])E\s?-?(\d{3,4})([a-d]|i{1,3}|iv|v)?(?![\d])/giu;
    let m;
    while ((m = re.exec(String(text || '')))) out.add('en:e' + m[2] + (m[3] ? m[3].toLowerCase() : ''));
    return [...out];
  }

  // Danske gengivelser af EU's faste formuleringer. Kun ordret oversættelse af kendte vendinger; ellers vises EU's originaltekst.
  const CHILD_DA = [
    [/not to be used in leave-on products designed for application on the nappy area of children under (three|\d+) years/i, m => `Må ikke bruges i produkter, der bliver på huden i bleområdet, til børn under ${n(m[1])} år`],
    [/not to be used in toothpaste intended for children under (three|\d+) years/i, m => `Må ikke bruges i tandpasta til børn under ${n(m[1])} år`],
    [/not to be used (?:in (?:products|preparations) )?for children under (three|\d+) years/i, m => `Må ikke bruges i produkter til børn under ${n(m[1])} år`],
    [/frequent use by children is not advisable/i, () => 'Hyppig brug til børn frarådes'],
    [/baby wipes/i, () => 'Særlige grænser for vådservietter og produkter til bleområdet']
  ];
  function n(x) { return /three/i.test(x) ? '3' : x; }
  function childDa(t) {
    for (const [re, f] of CHILD_DA) { const m = t.match(re); if (m) return f(m); }
    return '';
  }

  const RISK_DA = { high: 'Høj risiko for overeksponering', moderate: 'Moderat risiko for overeksponering' };

  // Kosmetik: split en INCI-liste i ingredienser.
  function splitInci(text) {
    if (!text) return [];
    return String(text)
      .replace(/\[[^\]]*\]/g, ' ')
      .split(/[,;•·\n]|\s\/\s/)
      .map(s => s.replace(/\(.*?\)/g, ' ').replace(/[*.]+$/g, '').replace(/\s+/g, ' ').trim().toUpperCase())
      .filter(s => s.length > 1 && s.length < 120);
  }

  function evaluate(product, phase, data) {
    const out = { phase: [], children: [], cosmetics: [], additives: [], meta: { cosingLoaded: !!(data && data.cosing), additivesLoaded: !!(data && data.additives) } };
    if (!product) return out;

    const text = product.ingredients_text_da || product.ingredients_text_en || product.ingredients_text || '';
    for (const r of FOOD_RULES) {
      const byText = TEXT_WORDS[r.id] && text && TEXT_WORDS[r.id].test(text);
      if (phase !== 'ingen' && r.phases.includes(phase) && (r.match(product) || byText)) {
        out.phase.push({ id: r.id, text: r.text, sources: r.sources });
      }
    }

    // EFSA-vurderinger af tilsætningsstoffer (via Open Food Facts)
    if (data && data.additives) {
      const seen = new Set();
      const all = tags(product, 'additives').concat(eNumbers(text));
      for (const t0 of all) {
        let t = t0, a = data.additives[t];
        if (!a && /[a-z]$/.test(t)) { t = t.replace(/(i{1,3}|iv|v|[a-d])$/, ''); a = data.additives[t]; }
        if (!a || seen.has(t)) continue;
        seen.add(t);
        if (a.risk === 'high' || a.risk === 'moderate') {
          out.additives.push({ id: t, text: (a.name || t.replace('en:', '').toUpperCase()) + ': ' + RISK_DA[a.risk], sources: [Object.assign({}, SRC.offAdditives, a.url ? { url: a.url } : {})] });
        }
      }
    }

    // EU-kosmetikregler (CosIng bilag II/III)
    if (data && data.cosing) {
      const names = splitInci(product.ingredients_text_da || product.ingredients_text_en || product.ingredients_text);
      const seen = new Map();
      for (const n of names) {
        const ids = data.cosing.index[n];
        if (!ids) continue;
        for (const id of ids) {
          if (seen.has(id)) {
            const prev = seen.get(id);
            if (prev && !prev.ingredients.includes(n)) { prev.ingredients.push(n); prev.text = prev.ingredients.join(', ') + prev.text.slice(prev.text.indexOf(':')); }
            continue;
          }
          seen.set(id, null);
          const e = data.cosing.entries[id];
          const kid = (phase === 'baby' || phase === 'barn') && e.child && e.child.length;
          if (e.annex === 'V' && !kid) continue; // tilladte konserveringsmidler vises kun, når EU har en betingelse om børn
          const label = e.annex === 'II' ? 'Forbudt i kosmetik i EU (bilag II)'
            : e.annex === 'III' ? 'Begrænset brug i kosmetik i EU (bilag III)'
            : 'Tilladt konserveringsmiddel med EU-betingelser (bilag V)';
          const f = { id: 'cosing-' + id, ingredient: n, ingredients: [n], text: n + ': ' + label + (e.ref ? ', nr. ' + e.ref : ''), conditions: e.conditions || '', sources: [SRC.cosing] };
          seen.set(id, f);
          if (kid) {
            const da = [...new Set(e.child.map(childDa).filter(Boolean))];
            out.children.push(Object.assign(f, { childDa: da, childEn: e.child }));
          } else {
            out.cosmetics.push(f);
          }
        }
      }
    }
    return out;
  }

  const api = { PHASES, SRC, FOOD_RULES, evaluate, splitInci, eNumbers, childDa };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TNRules = api;
})(this);
