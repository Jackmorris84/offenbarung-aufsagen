// Liest eine Excel-Datei (.xlsx) direkt im Gerät: Excel.lies(bytes) liefert je Blatt die Zeilen. Browser und Node (test.js).
(() => {
  const fehler = code => Object.assign(Error(code), { code });
  async function zip(b) {
    const d = new DataView(b.buffer, b.byteOffset, b.byteLength); let e = b.length - 22;
    while (e >= 0 && d.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw fehler('kaputt');
    const liste = new Map(); let p = d.getUint32(e + 16, true);
    for (let n = d.getUint16(e + 10, true); n--;) {
      const nl = d.getUint16(p + 28, true), name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl));
      liste.set(name, { art: d.getUint16(p + 10, true), groesse: d.getUint32(p + 20, true), ort: d.getUint32(p + 42, true) });
      p += 46 + nl + d.getUint16(p + 30, true) + d.getUint16(p + 32, true);
    }
    return async name => {
      const x = liste.get(name); if (!x) return '';
      const ab = x.ort + 30 + d.getUint16(x.ort + 26, true) + d.getUint16(x.ort + 28, true), roh = b.subarray(ab, ab + x.groesse);
      return new TextDecoder().decode(x.art ? await new Response(new Blob([roh]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer() : roh);
    };
  }
  const klar = s => s.replace(/&(#x?[\da-f]+|\w+);/gi, (a, c) => c[0] === '#' ? String.fromCodePoint(/^#x/i.test(c) ? parseInt(c.slice(2), 16) : +c.slice(1)) : { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[c] ?? a);
  // Geht ein XML durch: auf(name, attribute), zu(name), text(t)
  function xml(s, { auf, zu, text }) {
    for (const m of s.matchAll(/<!--[\s\S]*?-->|<[?!][^>]*>|<(\/?)(?:\w+:)?(\w+)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>|([^<]+)/g)) {
      if (m[5]) text?.(klar(m[5]));
      else if (m[2]) {
        if (m[1]) zu?.(m[2]);
        else { auf?.(m[2], n => klar(m[3].match(new RegExp(`(?:^|\\s)(?:\\w+:)?${n}\\s*=\\s*["']([^"']*)`))?.[1] ?? '')); if (m[4]) zu?.(m[2]); }
      }
    }
  }
  async function lies(b) {
    if (b[0] !== 0x50 || b[1] !== 0x4b) throw fehler('format');
    const datei = await zip(b), wb = await datei('xl/workbook.xml'); if (!wb) throw fehler('format');
    const ziele = {}, blaetter = [], texte = [];
    xml(await datei('xl/_rels/workbook.xml.rels'), { auf: (n, a) => { if (n === 'Relationship') ziele[a('Id')] = a('Target').replace(/^\/?(xl\/)?/, 'xl/'); } });
    xml(wb, { auf: (n, a) => { if (n === 'sheet') blaetter.push(a('id')); } });
    let imText = false, lautschrift = false;
    xml(await datei('xl/sharedStrings.xml'), {
      auf: n => { if (n === 'si') texte.push(''); if (n === 'rPh') lautschrift = true; if (n === 't') imText = !lautschrift; },
      zu: n => { if (n === 'rPh') lautschrift = false; if (n === 't') imText = false; }, text: t => { if (imText) texte[texte.length - 1] += t; },
    });
    return Promise.all(blaetter.map(async id => {
      const zeilen = []; let art = '', spalte = 0, wert = '', drin = false;
      xml(await datei(ziele[id] ?? ''), {
        auf: (n, a) => {
          if (n === 'row') { zeilen.push([]); spalte = -1; }
          if (n === 'c') { art = a('t'); wert = ''; const r = a('r').replace(/\d/g, ''); spalte = r ? [...r].reduce((s, c) => s * 26 + c.charCodeAt(0) - 64, 0) - 1 : spalte + 1; }
          if (n === 'v' || n === 't') drin = true;
        },
        zu: n => {
          if (n === 'v' || n === 't') drin = false;
          if (n === 'c' && spalte < 50) zeilen.at(-1)[spalte] = art === 's' ? texte[+wert] ?? '' : (!art || art === 'n') && wert ? String(+wert) : wert;   // Google schreibt „1.0“ statt „1“
        }, text: t => { if (drin) wert += t; },
      });
      return zeilen;
    }));
  }
  globalThis.Excel = { lies };
})();
