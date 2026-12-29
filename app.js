{
  const { vergleiche, besteMoeglichkeit, woerter, ausZeilen, ausText } = Vergleich;
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const HANDY = document.documentElement.dataset.art === 'handy';   // eigenständige Fassung ohne Claude (handy-bauen.mjs)
  const SHEET = { spreadsheetId: '', range: "'auswendig '!A1:B1000" };

  // ---------- Speicher: sofort im Browser, dazu im Konto (für Handy und Laptop) ----------
  const lies = (k, sonst) => { try { return JSON.parse(localStorage.getItem('offb-' + k)) ?? sonst; } catch { return sonst; } };
  const merke = (k, w) => { try { localStorage.setItem('offb-' + k, JSON.stringify(w)); } catch { /* ohne Browser-Speicher weiter */ } };
  let text = lies('text', null);           // {stand, kap: {1: [{v, t}]}}
  let immer = lies('immer', {});           // {"soll|ist": 1}
  let versuche = lies('versuche', []);     // [{at, von: [k, v], bis: [k, v], prozent, fehler}]
  let wahl = lies('wahl', null);           // {von: [k, v], bis: [k, v]}

  let wertung = lies('wertung', 'kulant'), erkennung = lies('erkennung', 'claude');

  // Alle Wörter des ganzen Textes: Hört die App eins davon, hat sie wohl klar verstanden.
  let schatz = null, schatzStand = 0;
  const wie = () => {
    if (!schatz || schatzStand !== text.stand) { schatz = new Set(alleVerse().flatMap(x => woerter(x.t).map(w => w.n))); schatzStand = text.stand; }
    return { kulant: wertung === 'kulant', wortschatz: schatz };
  };

  let db = null, basis = '', kette = Promise.resolve();
  const speichere = f => {
    if (!db) return Promise.resolve();
    return kette = kette.then(f).catch(() => { $('syncmeldung').textContent = 'Im Konto konnte gerade nicht gespeichert werden. In diesem Browser ist alles da.'; });
  };
  const sichereEinstellung = () => speichere(() => db.doc(basis).set({ stand: text?.stand ?? 0, immer }));
  const sichereText = () => speichere(async () => {
    for (const [k, verse] of Object.entries(text.kap)) await db.doc(`${basis}/text/kap-${k}`).set({ k: +k, stand: text.stand, verse });
    await db.doc(basis).set({ stand: text.stand, immer });
  });
  const sichereVersuch = v => speichere(() => db.doc(`${basis}/versuche/v-${v.at}`).set(v));

  async function verbinde() {
    if (!window.claude?.use) return;
    const [d, u] = await Promise.all([claude.use('db'), claude.use('user')]);
    const id = await u?.id();
    if (!d || !id) return;
    basis = `data/users/${id}/stand`;
    try {
      const e = await d.doc(basis).get();
      const fern = e.exists ? e.data() : null;
      if (!fern && e.metadata?.fromCache) return;
      db = d;
      if (fern) { immer = { ...fern.immer, ...immer }; merke('immer', immer); }
      if (fern && fern.stand > (text?.stand ?? 0)) {
        const s = await d.collection(`${basis}/text`).get(), kap = {};
        for (const x of s.docs) { const y = x.data(); if (y.stand === fern.stand) kap[y.k] = y.verse.map(z => ({ v: z.v, t: z.t })); }
        if (Object.keys(kap).length && !text) setzeText({ stand: fern.stand, kap }, false);
        else if (Object.keys(kap).length) { text = { stand: fern.stand, kap }; merke('text', text); if (!laeuft && !ergebnis) zeigeWahl(); }
      } else if (text && text.stand > (fern?.stand ?? 0)) sichereText();
      const s = await d.collection(`${basis}/versuche`).orderBy('at', 'desc').limit(40).get();
      const alle = new Map(s.docs.map(x => [x.data().at, { ...x.data() }]));
      for (const v of versuche) if (!alle.has(v.at)) { if (!s.metadata?.fromCache) sichereVersuch(v); alle.set(v.at, v); }
      versuche = [...alle.values()].sort((a, b) => b.at - a.at).slice(0, 40);
      merke('versuche', versuche); zeigeVerlauf();
    } catch { /* ohne Konto-Speicher läuft die App mit dem Browser-Speicher */ }
  }

  // ---------- Verse wählen ----------
  const kapitel = () => Object.keys(text?.kap ?? {}).map(Number).sort((a, b) => a - b);
  const alleVerse = () => kapitel().flatMap(k => text.kap[k].map(x => ({ k, v: x.v, t: x.t })));
  const vor = (a, b) => a[0] - b[0] || a[1] - b[1];
  const passage = () => alleVerse().filter(x => vor([x.k, x.v], wahl.von) >= 0 && vor([x.k, x.v], wahl.bis) <= 0);
  const name = (v, b) => v[0] === b[0] ? (v[1] === b[1] ? `${v[0]},${v[1]}` : `${v[0]},${v[1]}–${b[1]}`) : `${v[0]},${v[1]} – ${b[0]},${b[1]}`;
  const fuelle = (sel, werte, wert) => { sel.innerHTML = werte.map(w => `<option>${+w}</option>`).join(''); sel.value = wert; };
  const da = p => text.kap[p?.[0]]?.some(x => x.v === p[1]);

  function zeigeWahl() {
    const hat = kapitel().length > 0;
    $('wahl').hidden = $('umfang').hidden = !hat;
    $('arbeit').hidden = !hat;
    $('einrichtenZu').hidden = !hat;
    if (!hat) { $('einrichten').hidden = false; return; }
    if (!wahl || !da(wahl.von) || !da(wahl.bis)) {
      const k = kapitel()[0], l = text.kap[k];
      wahl = { von: [k, l[0].v], bis: [k, l[Math.min(2, l.length - 1)].v] };
    }
    if (vor(wahl.von, wahl.bis) > 0) wahl.bis = [...wahl.von];
    const nr = k => text.kap[k].map(x => x.v);
    fuelle($('vonK'), kapitel(), wahl.von[0]); fuelle($('vonV'), nr(wahl.von[0]), wahl.von[1]);
    fuelle($('bisK'), kapitel().filter(k => k >= wahl.von[0]), wahl.bis[0]);
    fuelle($('bisV'), nr(wahl.bis[0]).filter(v => wahl.bis[0] > wahl.von[0] || v >= wahl.von[1]), wahl.bis[1]);
    merke('wahl', wahl);
    const p = passage(), n = p.reduce((s, x) => s + woerter(x.t).length, 0);
    $('umfang').textContent = `Offenbarung ${name(wahl.von, wahl.bis)}: ${p.length} ${p.length === 1 ? 'Vers' : 'Verse'}, ${n} Wörter`;
    $('vorlage').innerHTML = $('richtig').innerHTML = p.map(x => `<p><sup>${+x.v}</sup>${esc(x.t)}</p>`).join('');
  }

  function waehle(neu) {
    wahl = neu;
    $('nachlesen').open = false;
    ergebnis = null; zeigeWahl(); zeigeSeite();
  }
  $('vonK').onchange = () => {
    const k = +$('vonK').value, l = text.kap[k];
    waehle({ von: [k, l[0].v], bis: [k, l.at(-1).v] });
  };
  $('vonV').onchange = () => waehle({ von: [wahl.von[0], +$('vonV').value], bis: wahl.bis });
  $('bisK').onchange = () => { const k = +$('bisK').value; waehle({ von: wahl.von, bis: [k, text.kap[k].at(-1).v] }); };
  $('bisV').onchange = () => waehle({ von: wahl.von, bis: [wahl.bis[0], +$('bisV').value] });
  $('ganz').onclick = () => { const k = wahl.von[0], l = text.kap[k]; waehle({ von: [k, l[0].v], bis: [k, l.at(-1).v] }); };
  $('wahl').onsubmit = e => e.preventDefault();

  // ---------- Bibeltext laden ----------
  function setzeText(neu, sichern = true) {
    text = neu; merke('text', text);
    if (sichern) sichereText();
    if (HANDY) navigator.storage?.persist?.().catch(() => {});
    $('einrichten').hidden = true;
    ergebnis = null; zeigeWahl(); zeigeSeite();
  }
  const anzahl = kap => Object.values(kap).reduce((s, l) => s + l.length, 0);

  $('ausSheet').onclick = async () => {
    const m = $('syncmeldung'), knopf = $('ausSheet');
    knopf.disabled = true; m.textContent = 'Verbinde mit Google Sheets …';
    try {
      const mcp = window.claude?.use ? await claude.use('mcp') : null;
      if (!mcp) throw { code: 'fehlt' };
      const r = await mcp.callTool('Google Sheets', 'get_values', SHEET);
      const p = typeof r.payload === 'string' ? JSON.parse(r.payload) : r.payload;
      const kap = ausZeilen(p?.values ?? []);
      if (!anzahl(kap)) throw { code: 'leer' };
      m.textContent = '';
      setzeText({ stand: Date.now(), kap });
      melde(`${anzahl(kap)} Verse aus ${Object.keys(kap).length} Kapiteln geladen.`);
    } catch (e) {
      m.textContent = {
        fehlt: 'Google Sheets ist hier nicht erreichbar. Öffne die App auf claude.ai oder füge den Text unten ein.',
        leer: 'Im Blatt „auswendig“ wurden keine Verse gefunden. Füge den Text unten ein.',
        needs_reauth: 'Google Sheets muss neu verbunden werden: claude.ai, Einstellungen, Konnektoren.',
        server_not_connected: 'Google Sheets ist nicht verbunden: claude.ai, Einstellungen, Konnektoren.',
        approval_required: 'Der Zugriff wurde nicht erlaubt. Tippe nochmal und wähle „Erlauben“.',
        not_in_manifest: 'Der Zugriff auf Google Sheets ist für diese App ausgeschaltet.',
        tool_error: 'Google hat das Blatt nicht geöffnet. Heißt es noch „auswendig“?',
      }[e?.code] ?? 'Das Laden hat nicht geklappt. Versuch es gleich nochmal oder füge den Text unten ein.';
    }
    knopf.disabled = false;
  };
  $('datei').onchange = async () => {
    const d = $('datei').files[0]; if (!d) return;
    const m = $('syncmeldung'); m.textContent = 'Datei wird gelesen …';
    try {
      const kap = (await Excel.lies(new Uint8Array(await d.arrayBuffer()))).map(ausZeilen).sort((a, b) => anzahl(b) - anzahl(a))[0];   // das Blatt mit den meisten Versen
      if (!kap || !anzahl(kap)) throw { code: 'leer' };
      m.textContent = '';
      setzeText({ stand: Date.now(), kap });
      melde(`${anzahl(kap)} Verse aus ${Object.keys(kap).length} Kapiteln geladen.`);
    } catch (e) {
      m.textContent = {
        format: 'Das ist keine Excel-Datei. Der Dateiname muss mit .xlsx enden.',
        leer: 'In der Datei wurden keine Verse gefunden. Es muss die Offenbarung-Datei mit „Kapitel 1“ und den Versen darunter sein.',
      }[e?.code] ?? 'Die Datei lässt sich nicht lesen. Ist der Browser aktuell und die Datei vollständig heruntergeladen?';
    }
    $('datei').value = '';
  };
  $('uebernehmen').onclick = () => {
    const kap = ausText($('einfuegen').value, wahl?.von[0] ?? 1);
    if (!anzahl(kap)) { $('syncmeldung').textContent = 'Im Feld steht noch kein Text.'; return; }
    $('einfuegen').value = ''; $('syncmeldung').textContent = '';
    setzeText({ stand: Date.now(), kap: { ...text?.kap, ...kap } });
    const k = Math.min(...Object.keys(kap).map(Number));
    waehle({ von: [k, kap[k][0].v], bis: [k, kap[k].at(-1).v] });
    melde(`${anzahl(kap)} ${anzahl(kap) === 1 ? 'Vers' : 'Verse'} übernommen.`);
  };
  $('kopieren').onclick = async () => {
    const alles = kapitel().map(k => `Kapitel ${k}\n` + text.kap[k].map(x => `${x.v}\t${x.t}`).join('\n')).join('\n');
    try { await navigator.clipboard.writeText(alles); $('kopiert').textContent = `${anzahl(text.kap)} Verse kopiert.`; }
    catch { $('kopiert').textContent = 'Kopieren wurde vom Browser nicht erlaubt.'; }
  };
  $('verwalten').onclick = () => { $('einrichten').hidden = false; $('einrichten').scrollIntoView({ block: 'start' }); };
  $('einrichtenZu').onclick = () => { $('einrichten').hidden = true; };

  // ---------- Aufnahme ----------
  let laeuft = false, fest = '', diktat = null, diktatGesperrt = false, bereit = !window.claude?.use, sr = null, srWill = false;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const feld = $('mitschrift');
  const melde = (t, warn) => { $('meldung').textContent = t; $('meldung').className = warn ? 'warn' : ''; };
  const MOBIL = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  const TASTATUR = (navigator.standalone ? 'Öffne die Seite direkt in Safari statt über den Startbildschirm. Oder: ' : '')
    + `Tippe ins Feld „Mitschrift“ und nutze das Mikrofon deiner Tastatur${MOBIL ? '' : ' (Windows: Windows-Taste + H)'}.`;

  function zeigeFeld(vorlaeufig = '') {
    feld.value = (fest + (vorlaeufig && fest && !/\s$/.test(fest) && !/^\s/.test(vorlaeufig) ? ' ' : '') + vorlaeufig).trimStart();
    feld.scrollTop = feld.scrollHeight; knoepfe();
  }
  const haengeAn = t => { fest += (fest && !/\s$/.test(fest) && !/^\s/.test(t) ? ' ' : '') + t; zeigeFeld(); };
  function knoepfe() { $('pruefen').disabled = laeuft || !feld.value.trim(); $('leeren').disabled = laeuft || !feld.value; }

  // Das Display soll beim Aufsagen nicht ausgehen.
  let wach = null;
  async function halteWach(an) {
    try { if (an && !wach) wach = await navigator.wakeLock?.request('screen'); else if (!an) { await wach?.release(); wach = null; } } catch { wach = null; }
  }

  function zeigeMikro(an, warte) {
    halteWach(an);
    laeuft = an; feld.readOnly = an;
    for (const e of $('wahl').querySelectorAll('select,button')) e.disabled = an;
    $('mikro').classList.toggle('an', an); $('mikro').setAttribute('aria-pressed', an);
    $('mikroText').textContent = warte ? 'Mikrofon wird geöffnet' : an ? 'Fertig, jetzt korrigieren' : feld.value.trim() ? 'Weiter aufsagen' : 'Aufsagen starten';
    $('mikroKlein').textContent = warte ? 'Falls gefragt wird: erlauben' : an ? 'Die App hört zu' : 'Der Bibeltext ist dabei verdeckt';
    $('mikroForm').setAttribute('rx', an && !warte ? 1 : 3);
    $('nachlesen').hidden = an; if (an) $('nachlesen').open = false;
    knoepfe();
  }
  function fertig(pruefe) { zeigeMikro(false); if (pruefe && feld.value.trim()) korrigiere(); }

  function richteDiktatEin(d) {
    diktat = d; zeigeErkennung();
    d.onFinal(e => haengeAn(e.text));
    d.onPartial(e => zeigeFeld(e.text));
    d.onState(({ state, reason }) => {
      if (state === 'starting') return zeigeMikro(true, true);
      if (state === 'listening') return zeigeMikro(true);
      if (state !== 'idle' || !laeuft) return;
      const ende = reason === 'stopped' || reason === 'viewer_stopped';
      if (!ende) melde({
        hidden: 'Pause, weil die App nicht mehr sichtbar war. Deine Worte sind noch da.',
        time_limit: 'Nach 60 Minuten ist Schluss. Deine Worte sind noch da.',
        rate_limited: 'Das Mikrofon ist gerade belegt. Versuch es gleich nochmal.',
      }[reason] ?? 'Die Aufnahme wurde unterbrochen. Du kannst weitermachen.', true);
      fertig(ende);
    });
  }
  function starteDiktat() {
    diktat.start({ language: 'de' }).catch(e => {
      if (e?.code === 'stopped') return;
      if (e?.code === 'unavailable') { diktatGesperrt = true; zeigeErkennung(); }
      zeigeMikro(false);
      melde(e?.code === 'not_granted' ? `Das Mikrofon ist für diese App nicht erlaubt. ${TASTATUR}`
        : e?.code === 'dismissed' ? 'Zum Mitschreiben braucht die App dein Ja zum Mikrofon. Tippe nochmal.'
        : e?.code === 'unavailable' ? (SR ? 'Dieser Weg geht hier nicht. Tippe nochmal, dann nutzt die App die Erkennung deines Browsers.' : `Spracherkennung geht hier nicht. ${TASTATUR}`)
        : 'Das Mikrofon hat nicht reagiert. Versuch es gleich nochmal.', true);
    });
  }
  function starteBrowser() {
    sr = new SR(); srWill = true;
    sr.lang = 'de-DE'; sr.interimResults = true; sr.maxAlternatives = 5;
    const verse = passage();
    sr.continuous = !/Android/i.test(navigator.userAgent);   // Android liefert im Dauerbetrieb Wörter doppelt
    let seit = Date.now(), schnell = 0;
    sr.onstart = () => { seit = Date.now(); zeigeMikro(true); };
    sr.onresult = ev => {
      let offen = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const r = ev.results[i];
        if (r.isFinal) haengeAn(besteMoeglichkeit(verse, fest, [...new Set(Array.from(r, a => a.transcript))], immer, wie())); else offen += r[0].transcript;
      }
      zeigeFeld(offen);
    };
    sr.onerror = ev => {
      if (ev.error === 'no-speech' || ev.error === 'aborted') return;
      srWill = false;
      if (HANDY && ev.error !== 'network' && navigator.mediaDevices?.getUserMedia) { fertig(false); return void spracheAbgelehnt(); }
      melde(ev.error === 'network' ? 'Die Spracherkennung braucht Internet. Deine Worte bis hier sind noch da.'
        : `Das Mikrofon ist nicht freigegeben. Falls du es gerade erlaubt hast, tippe nochmal. Sonst: ${TASTATUR}`, true);
      fertig(false);
    };
    sr.onend = () => {
      if (!laeuft) return;
      // Der Browser hört nach Sprechpausen von selbst auf: gleich weiter zuhören.
      schnell = Date.now() - seit < 800 ? schnell + 1 : 0;
      if (srWill && schnell < 4) { try { sr.start(); return; } catch { /* dann beenden */ } }
      if (srWill) { srWill = false; melde('Die Aufnahme wurde unterbrochen. Du kannst weitermachen.', true); return fertig(false); }
      fertig(true);
    };
    zeigeMikro(true, true); sr.start();
  }
  $('mikro').onclick = async () => {
    if (laeuft) {
      $('mikroText').textContent = 'Letzte Wörter kommen noch';
      if (sr && srWill) { srWill = false; sr.stop(); } else diktat?.stop();
      return;
    }
    fest = feld.value.trimEnd(); melde('');
    if (diktat && !diktatGesperrt && !(SR && erkennung === 'browser')) starteDiktat();
    else if (!bereit) melde('Das Mikrofon wird noch vorbereitet. Tippe gleich nochmal.');
    else if (SR) {
      const vorher = erlaubnis;
      if (HANDY && (erlaubnis === 'prompt' || erlaubnis === 'fehlt') && !await frageMikro()) return $('mikroFrage').scrollIntoView({ block: 'center' });
      ebenErlaubt = vorher !== 'granted' && erlaubnis === 'granted';
      if (erlaubnis === 'denied') return $('mikroFrage').scrollIntoView({ block: 'center' });
      if (!laeuft) starteBrowser();
    }
    else { melde(`Spracherkennung geht hier nicht. ${TASTATUR}`, true); feld.focus(); }
  };
  // ---------- Mikrofon-Erlaubnis (nur Handy-Fassung, in Claude fragt Claude selbst) ----------
  let erlaubnis = 'unbekannt';   // prompt, granted, denied, fehlt
  const BLOCKIERT = /iPhone|iPad/i.test(navigator.userAgent)
    ? 'So schaltest du es frei: Einstellungen des iPhones öffnen, Safari antippen, dann Mikrofon auf „Fragen“ oder „Erlauben“ stellen. Danach die App neu öffnen.'
    : 'So schaltest du es frei: Tippe oben links neben der Adresse auf das kleine Zeichen, dann auf „Berechtigungen“ oder „Mikrofon“ und erlaube es. Danach die Seite neu laden. '
      + (MOBIL ? 'Hilft das nicht: Handy-Einstellungen, Apps, Chrome, Berechtigungen, Mikrofon erlauben.' : '');
  const GESPERRT = /iPhone|iPad/i.test(navigator.userAgent)
    ? (navigator.standalone ? 'Vom Startbildschirm aus sperrt das iPhone die Spracherkennung manchmal. Öffne den Link direkt in Safari und wähle die Datei dort nochmal aus. ' : 'Schau in den iPhone-Einstellungen unter Allgemein, Tastatur, ob „Diktierfunktion aktivieren“ eingeschaltet ist. ') + 'Oder sag die Verse mit dem Mikrofon deiner Tastatur auf:'
    : 'Dein Browser lässt das Mitschreiben hier nicht zu. Öffne den Link direkt in Google Chrome. Oder sag die Verse mit dem Mikrofon deiner Tastatur auf:';
  let ebenErlaubt = false;
  function zeigeSperre() {
    $('mikroFrage').hidden = $('tastatur').hidden = false; $('mikroErlauben').hidden = true;
    $('mikroTitel').textContent = 'Die Spracherkennung ist gesperrt'; $('mikroGrund').textContent = GESPERRT;
  }
  $('tastatur').onclick = () => { feld.focus(); melde('Tippe jetzt auf das Mikrofon-Zeichen deiner Tastatur und sprich. Danach auf „Korrigieren“.'); };
  // Der Browser hat die Spracherkennung abgelehnt: herausfinden, woran es liegt
  async function spracheAbgelehnt() {
    if (ebenErlaubt) { ebenErlaubt = false; return melde('Das Mikrofon ist jetzt erlaubt. Tippe nochmal auf „Aufsagen starten“.'); }
    if (erlaubnis !== 'granted') { if (!await frageMikro()) return; return melde('Das Mikrofon ist jetzt erlaubt. Tippe nochmal auf „Aufsagen starten“.'); }
    zeigeSperre();
  }
  function zeigeErlaubnis(neu) {
    erlaubnis = neu; $('tastatur').hidden = true;
    $('mikroTitel').textContent = neu === 'denied' ? 'Das Mikrofon ist blockiert' : neu === 'fehlt' ? 'Kein Mikrofon gefunden' : 'Darf die App dein Mikrofon benutzen?';
    $('mikroFrage').hidden = !HANDY || !SR || neu === 'granted' || neu === 'unbekannt';
    $('mikroErlauben').hidden = neu === 'denied';
    $('mikroGrund').textContent = neu === 'denied' ? BLOCKIERT
      : neu === 'fehlt' ? 'Schließe eins an und tippe nochmal.'
      : 'Ohne Mikrofon kann sie nicht hören, was du aufsagst. Tippe auf den Knopf und dann im Fenster des Browsers auf „Erlauben“ oder „Zulassen“.';
  }
  async function frageMikro() {
    try {
      const strom = await navigator.mediaDevices.getUserMedia({ audio: true });
      for (const t of strom.getTracks()) t.stop();
      merke('mikro', 1); zeigeErlaubnis('granted'); return true;
    } catch (e) {
      const p = await navigator.permissions?.query({ name: 'microphone' }).catch(() => null);
      zeigeErlaubnis(e?.name === 'NotFoundError' ? 'fehlt' : p?.state === 'prompt' ? 'prompt' : 'denied');
      return false;
    }
  }
  async function pruefeErlaubnis() {
    if (!HANDY || !SR || !navigator.mediaDevices?.getUserMedia) return;
    try {
      const p = await navigator.permissions.query({ name: 'microphone' });
      zeigeErlaubnis(p.state); p.onchange = () => zeigeErlaubnis(p.state);
    } catch { zeigeErlaubnis(lies('mikro', 0) ? 'granted' : 'prompt'); }
  }
  $('mikroErlauben').onclick = async () => {
    melde(''); $('mikroErlauben').disabled = true;
    const ja = await frageMikro();
    $('mikroErlauben').disabled = false;
    if (ja) { melde('Mikrofon ist erlaubt. Du kannst jetzt aufsagen.'); $('mikro').focus(); }
  };
  const zeigeErkennung = () => { $('erkennungFeld').hidden = !(SR && diktat && !diktatGesperrt); };
  $('erkennung').value = erkennung;
  $('erkennung').onchange = () => { erkennung = $('erkennung').value; merke('erkennung', erkennung); };
  $('wertung').value = wertung;
  $('wertung').onchange = () => {
    wertung = $('wertung').value; merke('wertung', wertung);
    if (!ergebnis) return;
    ergebnis.schritte = vergleiche(ergebnis.verse, ergebnis.gesagt, immer, wie());
    ergebnis.doch.clear(); gewaehlt = -1; zaehle(); zeigeErgebnis();
  };
  feld.oninput = () => { knoepfe(); if (!laeuft) zeigeMikro(false); };
  $('leeren').onclick = () => { feld.value = fest = ''; zeigeMikro(false); melde(''); };
  $('pruefen').onclick = () => korrigiere();

  // ---------- Korrektur ----------
  let ergebnis = null;   // {verse, schritte, doch: Set, versuch}
  let gewaehlt = -1;
  // „doch“ dreht die Wertung eines angetippten Wortes um
  const istFehler = (s, i) => s.art !== 'ok' && (s.art !== 'nah') !== ergebnis.doch.has(i);

  function korrigiere() {
    const verse = passage();
    ergebnis = { verse, gesagt: feld.value, schritte: vergleiche(verse, feld.value, immer, wie()), doch: new Set(), versuch: { at: Date.now(), von: wahl.von, bis: wahl.bis } };
    versuche.unshift(ergebnis.versuch);
    zaehle(); zeigeSeite();
    $('ergebnis').scrollIntoView({ block: 'start' });
  }
  function zaehle() {
    let soll = 0, richtig = 0, fehler = 0;
    ergebnis.schritte.forEach((s, i) => {
      soll += s.anzahl;
      if (istFehler(s, i)) fehler += Math.max(1, s.anzahl); else richtig += s.anzahl;
    });
    const v = ergebnis.versuch;
    // 100 % nur, wenn wirklich nichts falsch ist
    v.prozent = fehler ? Math.min(99, Math.floor(100 * richtig / Math.max(1, soll))) : 100; v.fehler = fehler;
    ergebnis.soll = soll; ergebnis.richtig = richtig;
    versuche = versuche.slice(0, 40); merke('versuche', versuche); sichereVersuch({ ...v });
    zeigeVerlauf();
  }
  function zeigeErgebnis() {
    const { verse, schritte, versuch } = ergebnis;
    $('prozent').textContent = versuch.prozent + ' %';
    $('zahltext').textContent = versuch.fehler ? `${ergebnis.richtig} von ${ergebnis.soll} Wörtern richtig, ${versuch.fehler} Fehler` : `Alle ${ergebnis.soll} Wörter richtig. Amen!`;
    $('legende').hidden = !versuch.fehler && !schritte.some(s => s.art === 'nah');
    $('korrektur').innerHTML = verse.map((x, nr) => {
      const teile = schritte.map((s, i) => [s, i]).filter(([s]) => s.vers === nr);
      const kopf = `<p><sup>${+x.v}</sup>`;
      if (teile.length && teile.every(([s, i]) => s.art === 'fehlt' && !ergebnis.doch.has(i))) return `${kopf}<span class="ausgelassen">Ganzer Vers nicht aufgesagt</span></p>`;
      return kopf + teile.map(([s, i]) => {
        const k = `data-i="${i}"${i === gewaehlt ? ' data-w' : ''}`, cls = c => `class="${c}${i === gewaehlt ? ' gewaehlt' : ''}"`;
        if (s.art === 'ok') return esc(s.soll);
        if (s.art !== 'nah' && ergebnis.doch.has(i)) return `<button ${k} ${cls('doch')}>${esc(s.soll || s.ist)}</button>`;
        if (s.art === 'nah' && !ergebnis.doch.has(i)) return `<button ${k} ${cls('nah')}>${esc(s.soll)}</button>`;
        if (s.art === 'falsch' || s.art === 'nah') return `<button ${k} ${cls('falsch')}><b>${esc(s.ist)}</b><small>${esc(s.soll)}</small></button>`;
        if (s.art === 'fehlt') return `<button ${k} ${cls('fehlt')} aria-label="ausgelassen: ${esc(s.soll)}">${esc(s.soll)}</button>`;
        return `<button ${k} ${cls('extra')} aria-label="zu viel: ${esc(s.ist)}">${esc(s.ist)}</button>`;
      }).join(' ') + '</p>';
    }).join('');
    const s = schritte[gewaehlt];
    $('leiste').hidden = !s;
    if (s) {
      const doch = ergebnis.doch.has(gewaehlt);
      $('leisteText').textContent = s.art === 'fehlt' ? `Ausgelassen: „${s.soll}“` : s.art === 'extra' ? `Zu viel gesagt: „${s.ist}“`
        : s.art === 'nah' ? `Klingt ähnlich und zählt als richtig. Gehört: „${s.ist}“, im Text: „${s.soll}“` : `Gehört: „${s.ist}“, richtig ist: „${s.soll}“`;
      $('doch').textContent = doch === (s.art === 'nah') ? 'Habe ich richtig gesagt' : 'Als Fehler zählen';
      $('immer').hidden = s.art !== 'falsch' && !(s.art === 'nah' && Object.hasOwn(immer, s.key));
      $('immer').textContent = Object.hasOwn(immer, s.key) ? 'Nicht mehr so werten' : 'Immer so werten';
    }
  }
  $('korrektur').onclick = e => { const b = e.target.closest('button'); if (b) { gewaehlt = +b.dataset.i; zeigeErgebnis(); } };
  $('leisteZu').onclick = () => { gewaehlt = -1; zeigeErgebnis(); };
  $('doch').onclick = () => {
    ergebnis.doch.has(gewaehlt) ? ergebnis.doch.delete(gewaehlt) : ergebnis.doch.add(gewaehlt);
    gewaehlt = -1; zaehle(); zeigeErgebnis();
  };
  $('immer').onclick = () => {
    const key = ergebnis.schritte[gewaehlt].key, an = !Object.hasOwn(immer, key);
    if (an) immer[key] = 1; else delete immer[key];
    merke('immer', immer); sichereEinstellung();
    ergebnis.schritte.forEach((s, i) => { if (s.key === key) { s.art = an ? 'nah' : 'falsch'; ergebnis.doch.delete(i); } });
    gewaehlt = -1; zaehle(); zeigeErgebnis();
  };
  const zurueck = leer => { ergebnis = null; gewaehlt = -1; if (leer) feld.value = fest = ''; melde(''); zeigeSeite(); $('sprechen').scrollIntoView({ block: 'start' }); };
  $('nochmal').onclick = () => zurueck(true);
  $('bearbeiten').onclick = () => { zurueck(false); feld.focus(); };
  $('weiter').onclick = () => {
    const alle = alleVerse(), n = passage().length, i = alle.findIndex(x => !vor([x.k, x.v], wahl.bis)) + 1;
    const a = alle[i], b = alle[Math.min(i + n, alle.length) - 1];
    feld.value = fest = ''; waehle({ von: [a.k, a.v], bis: [b.k, b.v] }); melde('');
  };

  function zeigeSeite() {
    $('sprechen').hidden = !!ergebnis; $('ergebnis').hidden = !ergebnis;
    if (!ergebnis) { gewaehlt = -1; if (!laeuft) zeigeMikro(false); return; }
    const alle = alleVerse().at(-1);
    $('weiter').hidden = !vor([alle.k, alle.v], wahl.bis);
    zeigeErgebnis();
  }
  function zeigeVerlauf() {
    $('keine').hidden = versuche.length > 0;
    $('verlauf').innerHTML = versuche.slice(0, 8).map((v, i) => `<li><button data-i="${i}"><span>Offb ${esc(name(v.von, v.bis))}</span><strong>${+v.prozent} %</strong><small>${esc(new Date(v.at).toLocaleString('de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}, ${+v.fehler} Fehler</small><span class="strich"><i style="width:${+v.prozent}%"></i></span></button></li>`).join('');
  }
  $('verlauf').onclick = e => {
    const v = versuche[e.target.closest('button')?.dataset.i];
    if (v && !laeuft && da(v.von) && da(v.bis)) { feld.value = fest = ''; waehle({ von: [...v.von], bis: [...v.bis] }); }
  };

  // ---------- Start ----------
  const start = d => {
    if (d?.mitschrift) feld.value = fest = d.mitschrift;
    zeigeWahl(); zeigeVerlauf(); zeigeSeite(); verbinde();
    if (window.claude?.use) claude.use('dictation').then(x => { if (x) richteDiktatEin(x); }).catch(() => {}).finally(() => { bereit = true; });
  };
  window.claude?.hot?.snapshot?.(() => ({ mitschrift: feld.value }));
  pruefeErlaubnis();
  if (HANDY) navigator.serviceWorker?.register('sw.js').catch(() => {});
  if (window.claude?.hot?.ready) window.claude.hot.ready(start); else start(window.claude?.hot?.data);
}
