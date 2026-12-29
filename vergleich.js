// Wortvergleich: Bibeltext gegen das Gesprochene. Läuft im Browser und in Node (test.js).
(() => {
  const EINER = ['', 'ein', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf', 'dreizehn', 'vierzehn', 'fünfzehn', 'sechzehn', 'siebzehn', 'achtzehn', 'neunzehn'];
  const ZEHNER = ['', '', 'zwanzig', 'dreissig', 'vierzig', 'fünfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig'];
  const ORDNUNG = { 1: ['erst'], 3: ['dritt'], 7: ['siebt', 'siebent'], 8: ['acht'] };
  const FORMEN_EINS = new Set(['eins', 'ein', 'eine', 'einen', 'einem', 'einer', 'eines']);
  const FUELLWOERTER = new Set(['äh', 'ähm', 'öh', 'öhm', 'hm', 'hmm', 'mhm']);

  // Gleich klingende Wörter: Die Spracherkennung kann sie nicht sicher trennen.
  const GLEICHKLANG = { dass: 'das', statt: 'stadt', seid: 'seit', wider: 'wieder', wahr: 'war', mehr: 'meer', isst: 'ist', joseph: 'josef', andern: 'anderen', unsre: 'unsere', unsrem: 'unserem', unsren: 'unseren', unsern: 'unseren', unsres: 'unseres' };

  // Seltene Namen und Steine: Hier zählt ein ähnlicher Klang, weil die Erkennung sie oft falsch schreibt.
  const NAMEN = new Set('ephesus smyrna pergamon pergamus thyatira sardes philadelphia laodizea laodicea patmos asien johannes nikolaiten antipas isebel bileam balak david davids juda ruben gad asser naftali naphtali manasse simeon levi issaschar sebulon josef benjamin israel israels abaddon apollyon euphrat michael harmagedon babylon gog magog sodom ägypten zion mose moses halleluja manna alpha omega jaspis sardion sarder saphir chalzedon chalcedon smaragd sardonyx chrysolith beryll topas chrysopras hyazinth amethyst thyinholz'.split(' '));

  function zahlwort(n) {
    if (n < 20) return EINER[n];
    if (n < 100) return (n % 10 ? EINER[n % 10] + 'und' : '') + ZEHNER[Math.floor(n / 10)];
    if (n < 1000) return (n >= 200 ? EINER[Math.floor(n / 100)] : '') + 'hundert' + zahlwort(n % 100);
    return (n >= 2000 ? zahlwort(Math.floor(n / 1000)) : '') + 'tausend' + zahlwort(n % 1000);
  }

  const gleichklang = w => Object.hasOwn(GLEICHKLANG, w) ? GLEICHKLANG[w] : w;

  function grundform(wort) {
    let w = wort.normalize('NFC').toLowerCase().replace(/ß/g, 'ss').replace(/[^\p{L}\p{N}]/gu, '');
    if (/^\d{1,6}$/.test(w) && +w > 0) return zahlwort(+w);
    return w.replace(/^ein(?=hundert|tausend)/, '');
  }

  function woerter(text) {
    const glatt = text.replace(/[⟨⟩<>[\]]/g, '').replace(/(\d)[\s\u00a0\u202f.](?=\d{3}(?!\d))/g, '$1');
    const liste = [];
    for (const roh of glatt.split(/[\s\u00a0\u202f/]+/)) {
      const u = grundform(roh), n = gleichklang(u);
      if (!n) { if (roh && liste.length) liste.at(-1).roh += ' ' + roh; continue; }
      const z = roh.match(/^\D*(\d{1,6})(\.?)\D*$/);
      liste.push({ roh, u, n, zahl: z ? +z[1] : 0, ordnung: !!(z && z[2]) });
    }
    return liste;
  }

  const gesprochen = text => woerter(text).filter(w => !FUELLWOERTER.has(w.n));

  function abstand(a, b) {
    let alt = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const neu = [i];
      for (let j = 1; j <= b.length; j++)
        neu[j] = Math.min(alt[j] + 1, neu[j - 1] + 1, alt[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      alt = neu;
    }
    return alt[b.length];
  }
  const aehnlich = (a, b) => 1 - abstand(a, b) / Math.max(a.length, b.length, 1);

  const klang = w => w.replace(/ph/g, 'f').replace(/th/g, 't').replace(/[yü]/g, 'i').replace(/ck|c/g, 'k').replace(/tz|z/g, 's')
    .replace(/v/g, 'f').replace(/ä/g, 'e').replace(/([aeiou])h/g, '$1').replace(/(.)\1+/g, '$1');

  function gleich(soll, ist) {
    if (soll.n === ist.n) return true;
    if (ist.zahl === 1 && FORMEN_EINS.has(soll.n)) return true;
    if (ist.ordnung && ist.zahl < 20) {
      const staemme = ORDNUNG[ist.zahl] || [EINER[ist.zahl] + 't'];
      return staemme.some(s => soll.n.startsWith(s) && /^(e|en|er|es|em)$/.test(soll.n.slice(s.length)));
    }
    return false;
  }

  function nameKlingt(soll, istN) {
    if (!NAMEN.has(soll) || Math.abs(soll.length - istN.length) > 4) return false;
    const a = klang(soll), b = klang(istN);
    return a === b || (soll.length > 3 && aehnlich(a, b) >= (NAMEN.has(istN) ? 0.85 : 0.65));
  }

  // ---------- Kulante Wertung: ungefähr gleicher Klang zählt ----------
  // Lautschrift, in der ähnlich gesprochene Laute gleich sind: b/p, d/t, g/k, s/z, ö/e, ü/i, -m/-n am Ende
  const lautCache = new Map();
  function laut(w) {
    let l = lautCache.get(w);
    if (l === undefined) {
      l = w.replace(/sch/g, 'S').replace(/chs|x/g, 'ks').replace(/ch/g, 'X').replace(/ph|v/g, 'f').replace(/th|d/g, 't')
        .replace(/tz|z/g, 's').replace(/ck|c|g|q/g, 'k').replace(/b/g, 'p').replace(/m$/, 'n')
        .replace(/äu|eu|oi/g, 'Y').replace(/ei|ai|ey|ay/g, 'A').replace(/ie/g, 'i').replace(/[äö]/g, 'e').replace(/[üyj]/g, 'i')
        .replace(/([aeiouAY])h/g, '$1').replace(/(.)\1+/g, '$1');
      lautCache.set(w, l);
    }
    return l;
  }
  const VOKAL = new Set('aeiouAY');
  // vokal: Kosten eines vertauschten Vokals. Ein anderer Anfangslaut zählt extra, damit „nicht“ und „Licht“ getrennt bleiben.
  function lautNaehe(a, b, vokal) {
    const max = Math.max(a.length, b.length);
    if (!max || Math.abs(a.length - b.length) > 0.35 * max) return 0;
    let alt = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const neu = [i];
      for (let j = 1; j <= b.length; j++) {
        const x = a[i - 1], y = b[j - 1];
        neu[j] = Math.min(alt[j] + 1, neu[j - 1] + 1, alt[j - 1] + (x === y ? 0 : VOKAL.has(x) && VOKAL.has(y) ? vokal : 1));
      }
      alt = neu;
    }
    return 1 - (alt[b.length] + (a[0] === b[0] ? 0 : 0.5)) / max;
  }
  const ZAHLEN = new Set([...Array(99)].map((_, i) => zahlwort(i + 1)).concat('hundert', 'tausend').map(w => w.replace(/^ein$/, 'eins')));

  // bekannt: Das Gehörte ist selbst ein Wort der Offenbarung, also wohl klar verstanden. Dann strenger.
  function klingtWie(soll, ist, bekannt) {
    if ((ZAHLEN.has(soll) && ZAHLEN.has(ist)) || (NAMEN.has(soll) && NAMEN.has(ist))) return 0;
    const a = laut(soll), b = laut(ist);
    if (a === b) return 1;
    if (Math.max(a.length, b.length) <= 3) return 0;
    const n = lautNaehe(a, b, bekannt ? 1 : 0.6);
    return n >= (bekannt ? 0.82 : 0.7) ? n : 0;
  }

  // Mehrere Fehler hintereinander, die zusammen richtig klingen („weiß Sagung“, „in dem“ / „indem“), sind ein Hörfehler.
  function fasseZusammen(schritte, bekannt) {
    const aus = [], teil = s => s.key.split('|');
    for (let i = 0; i < schritte.length;) {
      let j = i;
      while (j < schritte.length && /falsch|fehlt|extra/.test(schritte[j].art) && schritte[j].vers === schritte[i].vers) j++;
      const lauf = schritte.slice(i, j), soll = lauf.map(s => teil(s)[0]).join(''), ist = lauf.map(s => teil(s)[1]).join('');
      if (lauf.length > 1 && lauf.length <= 6 && soll && ist && !lauf.some(s => ZAHLEN.has(teil(s)[1]))) {
        const a = laut(soll), b = laut(ist), klar = lauf.every(s => !teil(s)[1] || bekannt.has(teil(s)[1]));
        if (a === b || (a.length >= 5 && lautNaehe(a, b, 0.6) >= (klar ? 0.85 : 0.75))) {
          aus.push({ art: 'nah', soll: lauf.map(s => s.soll).filter(Boolean).join(' '), ist: lauf.map(s => s.ist).filter(Boolean).join(' '),
            anzahl: lauf.reduce((n, s) => n + s.anzahl, 0), vers: lauf[0].vers, key: soll + '|' + ist });
          i = j; continue;
        }
      }
      if (j === i) j++;
      aus.push(...schritte.slice(i, j)); i = j;
    }
    return aus;
  }

  /**
   * verse: [{k, v, t}], gesagt: Text, immer: {"soll|ist": 1}
   * wie: {kulant, wortschatz: Set aller Wörter des ganzen Textes}
   * Ergebnis: Schritte {art: ok|nah|falsch|fehlt|extra, soll, ist, vers, key}
   */
  function vergleiche(verse, gesagt, immer = {}, wie = {}) {
    const E = verse.flatMap((x, vers) => woerter(x.t).map(w => ({ ...w, vers })));
    const S = gesprochen(gesagt);
    const kulant = !!wie.kulant, bekannt = wie.wortschatz ?? new Set(E.map(w => w.n));
    const n = E.length, m = S.length, breite = m + 1, gross = n * m > 4e6;
    const zug = new Uint8Array((n + 1) * breite);
    const zeilen = [0, 1, 2, 3].map(() => new Float32Array(breite));
    for (let j = 0; j <= m; j++) zeilen[0][j] = j;
    zug.fill(2, 1, breite);

    // Wörter als Nummern vergleichen, das ist bei langen Texten viel schneller als Zeichenketten.
    const nummern = new Map([['', 0]]);
    const nr = w => { let x = nummern.get(w); if (x === undefined) nummern.set(w, x = nummern.size); return x; };
    // Zusammengezogene Wörter: „Menschen Sohn“ = „Menschensohn“
    const kette = (L, ende, k) => { let s = ''; for (let i = ende - k; i < ende; i++) s += L[i].u; return s; };
    const Su = Int32Array.from(S, w => nr(w.u));
    const S2 = [2, 3, 4].map(k => S.map((_, i) => i + 1 >= k ? kette(S, i + 1, k) : ''));
    const S2n = S2.map(l => Int32Array.from(l, nr));

    // Kosten je verschiedenem Wortpaar nur einmal rechnen. Unter 0 heißt: gleich.
    const arten = new Map(), Sart = new Int32Array(m), Sbsp = [];
    S.forEach((w, j) => {
      const key = w.n + '|' + w.zahl + w.ordnung;
      if (!arten.has(key)) { arten.set(key, Sbsp.length); Sbsp.push(w); }
      Sart[j] = arten.get(key);
    });
    const kosten = new Map();
    const kostenFuer = e => {
      let c = kosten.get(e.n);
      if (!c) kosten.set(e.n, c = Float32Array.from(Sbsp, s => {
        if (gleich(e, s)) return -1;
        if (Object.hasOwn(immer, e.n + '|' + s.n)) return 0.2;
        if (nameKlingt(e.n, s.n)) return 0.3;
        const k = !kulant ? 0 : gross ? +(laut(e.n) === laut(s.n)) : klingtWie(e.n, s.n, bekannt.has(s.n));
        if (k) return 0.22 + 0.8 * (1 - k);
        return gross ? (e.n.slice(0, 3) === s.n.slice(0, 3) ? 1.3 : 1.9) : 1 + 0.9 * (1 - aehnlich(e.n, s.n));
      }));
      return c;
    };

    // Züge: 1 fehlt, 2 extra, 3 gleich, 4 Tausch, 5 Klang/immer, 10+k: k gesagte = 1 Wort, 20+k: 1 gesagtes = k Wörter, 30+k: Name aus k Teilen
    for (let i = 1; i <= n; i++) {
      const e = E[i - 1], z = zeilen[i & 3], vor = zeilen[(i - 1) & 3];
      const c = kostenFuer(e), eu = nr(e.u), istName = NAMEN.has(e.n);
      const e2 = i >= 2 && E[i - 2].vers === e.vers ? nr(kette(E, i, 2)) : 0;
      const e3 = i >= 3 && E[i - 3].vers === e.vers ? nr(kette(E, i, 3)) : 0;
      z[0] = i; zug[i * breite] = 1;
      for (let j = 1; j <= m; j++) {
        let best = vor[j] + 1, art = 1, x = z[j - 1] + 1;
        if (x < best - 1e-6) { best = x; art = 2; }
        const cj = c[Sart[j - 1]];
        x = vor[j - 1] + (cj < 0 ? 0 : cj);
        if (x < best - 1e-6) { best = x; art = cj < 0 ? 3 : cj < 0.5 ? 5 : 4; }
        for (let k = 2; k <= 4 && k <= j; k++) {
          if (S2n[k - 2][j - 1] === eu) { x = vor[j - k] + 0.05; if (x < best - 1e-6) { best = x; art = 10 + k; } }
          else if (istName && k < 4 && nameKlingt(e.n, S2[k - 2][j - 1])) { x = vor[j - k] + 0.5; if (x < best - 1e-6) { best = x; art = 30 + k; } }
        }
        const su = Su[j - 1];
        if (e2 && e2 === su) { x = zeilen[(i - 2) & 3][j - 1] + 0.05; if (x < best - 1e-6) { best = x; art = 22; } }
        if (e3 && e3 === su) { x = zeilen[(i - 3) & 3][j - 1] + 0.05; if (x < best - 1e-6) { best = x; art = 23; } }
        z[j] = best; zug[i * breite + j] = art;
      }
    }

    const schritte = [];
    for (let i = n, j = m; i > 0 || j > 0;) {
      const a = zug[i * breite + j];
      const [di, dj] = a === 1 ? [1, 0] : a === 2 ? [0, 1] : a > 30 ? [1, a - 30] : a > 20 ? [a - 20, 1] : a > 10 ? [1, a - 10] : [1, 1];
      const soll = E.slice(i - di, i), ist = S.slice(j - dj, j);
      i -= di; j -= dj;
      schritte.push({
        art: a === 1 ? 'fehlt' : a === 2 ? 'extra' : a === 4 ? 'falsch' : a === 5 || a > 30 ? 'nah' : 'ok',
        soll: soll.map(w => w.roh).join(' '), ist: ist.map(w => w.roh).join(' '),
        anzahl: di, vers: di ? soll[0].vers : -1,
        key: soll.map(w => w.n).join('') + '|' + ist.map(w => w.n).join(''),
      });
    }
    schritte.reverse();
    let vers = schritte.find(s => s.vers >= 0)?.vers ?? 0;
    for (const s of schritte) s.vers < 0 ? s.vers = vers : vers = s.vers;
    return kulant ? fasseZusammen(schritte, bekannt) : schritte;
  }

  // Bietet die Erkennung mehrere Möglichkeiten an, gewinnt die, die am besten zum Bibeltext passt.
  function besteMoeglichkeit(verse, bisher, liste, immer, wie) {
    if (liste.length < 2 || verse.reduce((n, x) => n + x.t.length, 0) > 12000) return liste[0];
    const punkte = t => vergleiche(verse, bisher + ' ' + t, immer, wie)
      .reduce((p, s) => p + (s.art === 'ok' ? s.anzahl : s.art === 'nah' ? 0.7 * s.anzahl : s.art === 'fehlt' ? 0 : -0.5), 0);
    let beste = liste[0], max = punkte(beste);
    for (const t of liste.slice(1)) { const p = punkte(t); if (p > max + 1e-6) { max = p; beste = t; } }
    return beste;
  }

  // Text einlesen: aus dem Google Sheet (Zeilen mit zwei Spalten) oder als Fließtext mit Versnummern.
  const KAPITEL = /^\s*(?:Kapitel|Offenbarung|Offb\.?)\s*(\d{1,2})\s*$/i;

  function ausZeilen(zeilen) {
    const kap = {}; let k = 0;
    for (const z of zeilen) {
      const a = String(z[0] ?? '').trim(), b = String(z[1] ?? '').replace(/\s+/g, ' ').trim();
      const h = a.match(KAPITEL);
      if (h) { k = +h[1]; kap[k] = []; continue; }
      if (!k || !b) continue;
      const v = /^\d{1,3}$/.test(a) ? +a : a ? 0 : (kap[k].at(-1)?.v ?? 0) + 1;   // leere Nummer = nächster Vers (Offb 12,18)
      if (v) kap[k].push({ v, t: b });
    }
    for (const x in kap) if (!kap[x].length) delete kap[x];
    return kap;
  }

  function ausText(text, kapitel = 1) {
    if (/\t/.test(text)) {
      const kap = ausZeilen(text.split(/\r?\n/).map(z => z.split('\t').map(c => c.replace(/^"|"$/g, ''))));
      if (Object.keys(kap).length) return kap;
      text = text.replace(/\t/g, ' ');
    }
    const kap = {}; let k = kapitel, teil = [];
    const ablegen = () => {
      const roh = teil.join(' ').replace(/\s+/g, ' ').trim(); teil = [];
      if (!roh) return;
      // Nur die jeweils nächste erwartete Zahl gilt als Versnummer, damit „24 Älteste“ Text bleibt.
      const treffer = [...roh.matchAll(/(?:^|\s)(\d{1,3})(?=[\s.)]*[^\d\s.)])[.)]?/g)];
      const verse = []; let pos = 0, nr = 0;
      for (const t of treffer) {
        const z = +t[1];
        if (nr === 0 ? t.index === 0 : z === nr + 1) {
          if (nr) verse.push({ v: nr, t: roh.slice(pos, t.index).trim() });
          nr = z; pos = t.index + t[0].length;
        }
      }
      verse.push({ v: nr || 1, t: roh.slice(pos).trim() });
      kap[k] = verse.filter(x => x.t);
    };
    for (const zeile of text.split(/\r?\n/)) {
      const h = zeile.match(KAPITEL);
      if (h) { ablegen(); k = +h[1]; } else teil.push(zeile);
    }
    ablegen();
    return kap;
  }

  globalThis.Vergleich = { vergleiche, besteMoeglichkeit, woerter, zahlwort, ausZeilen, ausText };
})();
