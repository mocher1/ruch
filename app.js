'use strict';

/* ---------- Konfiguracja domyślna (arkusz Ustawienia i Progi może ją nadpisać) ---------- */

const DOMYSLNE = {
  masa_kg: 95,
  cel_tydzien_kcal: 300, // kcal do paska na tydzień; tyle wysiłku co dawne 600 pkt (np. 3 spacery i zestaw domowy)
  etap_kcal: 3850,
  cel_kcal: 38500,
  kompensacja: 0.3,
  cel_kcal_dzien: 2150, // Mifflin-St Jeor dla 95 kg i 185 cm x ok. 1,4 (siedząca praca, ok. 4 km chodzenia dziennie), minus ok. 550
  // Cel składu dnia: białko na kg masy, tłuszcz jako % celu kcal, węglowodany reszta (zalecenia dla ćwiczących na redukcji).
  bialko_g_na_kg: 1.6,
  tluszcz_proc: 30,
  typy: {
    // sila: jaka część kcal wpisu idzie do indeksu Siła (reszta do Wytrzymałości).
    mikro:    { nazwa: 'Mikro-ruch', opis: '5-10 min', minuty: 8, met: 3.8, sila: 0.5 },
    spacer:   { nazwa: 'Spacer', opis: '30 min', minuty: 30, met: 3.5, sila: 0, dodatek: { minuty: 15 } },
    dom:      { nazwa: 'Dom: zestaw', opis: 'ok. 12 min', minuty: 12, met: 3.8, sila: 1 },
    silownia: { nazwa: 'Siłownia', opis: '45 min', minuty: 45, met: 5.0, sila: 1 }
  },
  sciezki: [
    { id: 'pompki', nazwa: 'Pompki', opis: 'max w jednej serii', jednostka: 'powt.', start: 7, progi: [10, 15, 20, 25, 30], max: 200 },
    { id: 'przysiady', nazwa: 'Przysiady', opis: 'max bez obciążenia', jednostka: 'powt.', start: 20, progi: [25, 35, 50, 75], max: 500 },
    { id: 'deska_s', nazwa: 'Deska', opis: 'sekundy', jednostka: 's', start: null, progi: [30, 45, 60, 90, 120], max: 900 },
    { id: 'przysiad_sztanga_kg', nazwa: 'Przysiad ze sztangą', opis: 'ciężar, 1 powt.', jednostka: 'kg', start: null, progi: [47.5, 70, 95], max: 300 },
    { id: 'wyciskanie_kg', nazwa: 'Wyciskanie leżąc', opis: 'ciężar', jednostka: 'kg', start: null, progi: [37.5, 57.5, 75], max: 300 },
    { id: 'martwy_ciag_kg', nazwa: 'Martwy ciąg', opis: 'ciężar', jednostka: 'kg', start: null, progi: [57.5, 95, 120], max: 350 }
  ]
};
const KOLEJNOSC_TYPOW = ['mikro', 'spacer', 'dom', 'silownia'];
const POLA_TESTU = [
  { id: 'pompki', etykieta: 'Pompki, max' },
  { id: 'przysiady', etykieta: 'Przysiady, max' },
  { id: 'deska_s', etykieta: 'Deska, sekundy' },
  { id: 'pas_cm', etykieta: 'Obwód pasa, cm', min: 50, max: 200 },
  { id: 'przysiad_sztanga_kg', etykieta: 'Przysiad ze sztangą, kg', silownia: true },
  { id: 'wyciskanie_kg', etykieta: 'Wyciskanie leżąc, kg', silownia: true },
  { id: 'martwy_ciag_kg', etykieta: 'Martwy ciąg, kg', silownia: true }
];
const DNI_MIEDZY_TESTAMI = 30;
const KCAL_NA_KG = 7700;
const WAGA_ZAKRES = [40, 250];

/* ---------- Pomocnicze ---------- */

function czytajLS(k, dom) {
  try { const v = localStorage.getItem(k); return v == null ? dom : JSON.parse(v); } catch (e) { return dom; }
}
function zapiszLS(k, v) {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* tryb prywatny albo brak miejsca */ }
}
const fmt = (n, miejsca = 0) => Number(n).toLocaleString('pl-PL', { minimumFractionDigits: miejsca, maximumFractionDigits: miejsca });
const fmtW = v => fmt(v, v % 1 ? 1 : 0);
const ddmm = d => String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0');
const nowyId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const suma = (arr, pole) => arr.reduce((s, x) => s + (Number(x[pole]) || 0), 0);
function poczatekDnia(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
function poczatekTygodnia(d) { const x = poczatekDnia(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
function dodajDni(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const maWartosc = v => v !== null && v !== undefined && v !== '' && !isNaN(Number(v));
// Twarda spacja po krótkich słowach, żeby "Na", "za", "w" nie zostawały same na końcu wiersza.
// Dwa przebiegi: jeden zjada spację po krótkim słowie, więc sąsiednie krótkie słowo ("kg za") łapie dopiero drugi.
// Liczba trzyma się następnego słowa ("0,5 kg", "40 dni").
const bezSierot = s => [1, 2].reduce(t => t.replace(/(^|[ \u00a0])(\S{1,2}) /g, '$1$2\u00a0'), s).replace(/(\d) (?=\S)/g, '$1\u00a0');
// Polska odmiana po liczebniku: 1 pompka, 2-4 i 22-24 pompki, 5-21 pompek.
const odmiana = (n, [jeden, kilka, wiele]) => n === 1 ? jeden : (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14)) ? kilka : wiele;
const ruchOgraniczony = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- Konfiguracja z arkusza ---------- */

function zbudujKonfig(ustawienia, progi) {
  const k = JSON.parse(JSON.stringify(DOMYSLNE));
  const u = ustawienia || {};
  const liczba = v => maWartosc(v) ? Number(v) : null;
  for (const pole of ['masa_kg', 'cel_tydzien_kcal', 'etap_kcal', 'cel_kcal', 'kompensacja', 'cel_kcal_dzien', 'bialko_g_na_kg', 'tluszcz_proc']) {
    if (liczba(u[pole]) != null) k[pole] = liczba(u[pole]);
  }
  for (const typ of KOLEJNOSC_TYPOW) {
    for (const pole of ['minuty', 'met']) {
      const v = liczba(u[typ + '_' + pole]);
      if (v != null) k.typy[typ][pole] = v;
    }
  }
  if (Array.isArray(progi) && progi.length) {
    for (const s of k.sciezki) {
      const wiersze = progi.filter(p => p.sciezka === s.id && liczba(p.wartosc) != null)
        .sort((a, b) => Number(a.kolejnosc) - Number(b.kolejnosc));
      if (wiersze.length) s.progi = wiersze.map(p => Number(p.wartosc));
    }
  }
  return k;
}

/* ---------- Liczenie wpisu ---------- */

// Jedna liczba w całej aplikacji: kcal do paska = spalone minus spoczynek (1 MET) minus kompensacja jedzeniem.
// Od 01.12.2026 zamiast punktów; stare wpisy mają w arkuszu jeszcze kolumny punktów, aplikacja ich nie czyta.
function policzWpis(typ, opcje, k) {
  const t = k.typy[typ];
  const plus = !!(opcje.plus && t.dodatek);
  const minuty = t.minuty + (plus ? t.dodatek.minuty : 0);
  const godziny = minuty / 60;
  return {
    id: nowyId(),
    ts: new Date().toISOString(),
    typ,
    minuty,
    kcal_spalone: Math.round(t.met * k.masa_kg * godziny),
    kcal_do_paska: Math.round(Math.max(0, t.met - 1) * k.masa_kg * godziny * (1 - k.kompensacja)),
    cofniety: false
  };
}

// Podział kcal wpisu na indeksy liczony przy odczycie, więc obejmuje też wpisy sprzed zmiany.
const kcalSily = (w, k = K) => Math.round((Number(w.kcal_do_paska) || 0) * ((k.typy[w.typ] || { sila: 0 }).sila));
const kcalWytrz = (w, k = K) => (Number(w.kcal_do_paska) || 0) - kcalSily(w, k);
const sumaF = (arr, f) => arr.reduce((s, x) => s + f(x), 0);

/* ---------- Dane demo ---------- */

function daneDemo() {
  let ziarno = 7;
  const los = () => { ziarno = (ziarno * 16807) % 2147483647; return ziarno / 2147483647; };
  const k = zbudujKonfig({}, []);
  const wpisy = [];
  const dzis = poczatekDnia(new Date());
  for (let d = 34; d >= 1; d--) {
    const dzien = dodajDni(dzis, -d);
    const r = los();
    let typ = null;
    if (r < 0.18) typ = 'spacer';
    else if (r < 0.30) typ = 'dom';
    else if (r < 0.40) typ = 'silownia';
    else if (r < 0.48) typ = 'mikro';
    if (!typ) continue;
    const w = policzWpis(typ, { plus: typ === 'spacer' && los() < 0.4 }, k);
    los(); // dawne losowanie "po pracy": zostaje, żeby ciąg danych demo się nie przesunął
    dzien.setHours(17 + Math.floor(los() * 4), Math.floor(los() * 60));
    w.ts = dzien.toISOString();
    wpisy.push(w);
  }
  const dataTestu = dodajDni(dzis, -27);
  // Posiłki z 20 dni: śniadanie, obiad, kolacja. Losowane po wpisach ruchu, żeby nie zmienić ich ciągu.
  const sniadania = [['Owsianka z bananem', 450], ['Kanapki z szynką i serem', 520], ['Jogurt grecki z miodem', 250]];
  const obiady = [['Schabowy z ziemniakami i surówką', 770, 'Schabowy panierowany 160 g, ziemniaki 200 g, surówka 150 g'], ['Makaron z kurczakiem', 680],
    ['Zupa pomidorowa z makaronem', 320], ['Kebab duży w bułce', 1150, 'Bułka 180 g, mięso 220 g, sosy 70 g, warzywa 130 g'], ['Sałatka z tuńczykiem', 410]];
  const kolacje = [['Kanapki z szynką i serem', 520], ['Pizza, 3 kawałki', 840, '3 kawałki pizzy 32 cm po ok. 110 g'], ['Sałatka z tuńczykiem', 410], ['Jajecznica z 3 jaj na maśle', 330]];
  // Skład demo (białko, węglowodany, tłuszcz w g), dopasowany do kcal jak w arkuszu.
  const skladDemo = { 'Owsianka z bananem': [15, 75, 10], 'Kanapki z szynką i serem': [28, 55, 21], 'Jogurt grecki z miodem': [15, 25, 10],
    'Schabowy z ziemniakami i surówką': [40, 60, 37], 'Makaron z kurczakiem': [42, 85, 18], 'Zupa pomidorowa z makaronem': [10, 50, 9],
    'Kebab duży w bułce': [55, 110, 54], 'Sałatka z tuńczykiem': [32, 15, 25], 'Pizza, 3 kawałki': [35, 100, 33], 'Jajecznica z 3 jaj na maśle': [19, 2, 27] };
  const jedzenie = [];
  for (let d = 20; d >= 0; d--) {
    [[sniadania, 8], [obiady, 14], [kolacje, 19]].forEach(([lista, godz], i) => {
      if (d === 0 && i > 0) return; // dziś na razie tylko śniadanie
      const [opis, kcal, zalozenia] = lista[Math.floor(los() * lista.length)];
      const t = dodajDni(dzis, -d);
      t.setHours(godz, Math.floor(los() * 50));
      jedzenie.push(Object.assign({ id: `demo-p${d}-${i}`, ts: t.toISOString(), opis, kcal, zrodlo: zalozenia ? 'ai' : 'ja', zalozenia: zalozenia || '', usuniety: false },
        dopasujSklad(skladDemo[opis], kcal)));
    });
  }
  // Waga rano z trzech tygodni: dni temu, kg.
  const waga = [[18, 95.2], [16, 94.6], [12, 94.9], [9, 94.1], [5, 94.3], [2, 93.7]].map(([d, kg]) => {
    const t = dodajDni(dzis, -d);
    t.setHours(7, 10);
    return { id: 'demo-w' + d, ts: t.toISOString(), kg, usuniety: false };
  });
  return {
    wpisy,
    testy: [{ id: 'demo-test', data: dataTestu.toISOString(), pompki: 7, przysiady: 20, deska_s: 35, pas_cm: 104,
      przysiad_sztanga_kg: null, wyciskanie_kg: null, martwy_ciag_kg: null, usuniety: false }],
    ustawienia: {},
    progi: [],
    jedzenie,
    waga
  };
}

/* ---------- Magazyn: demo w pamięci telefonu albo Apps Script z kolejką ----------
   Operacje wysyłane do Apps Script (action):
   add {wpis} · undo {id} · restore {id} · update {id, zmiany}
   test {test} · delete_test {id} · restore_test {id}
   food_add {posilek} · food_update {id, zmiany} · food_delete {id} · food_restore {id}
   weight_add {pomiar} · weight_delete {id} · weight_restore {id}
   Posiłek bez kcal (albo zmiany.kcal = null) szacuje model po stronie skryptu; odpowiedź niesie wynik.
   wskazowki {dni} idzie od razu, poza kolejką: tylko czyta arkusz i zwraca wskazówki modelu.  */

// Dane zapisane przed dodaniem jedzenia nie mają tej listy. Listy waga nie uzupełniamy: jej brak znaczy, że skrypt
// tego konta jeszcze nie zna wagi, więc sekcja się nie pokazuje (nieznana operacja zatrzymałaby kolejkę).
const uzupelnij = d => { if (d && !Array.isArray(d.jedzenie)) d.jedzenie = []; return d; };
const czekaNaSzacunek = op => (op.action === 'food_add' && !maWartosc(op.posilek.kcal)) ||
  (op.action === 'food_update' && 'kcal' in op.zmiany && !maWartosc(op.zmiany.kcal));

class Magazyn {
  constructor(api, klucz, wymusDemo) {
    this.api = api;
    this.klucz = klucz;
    this.demo = wymusDemo || !api || !klucz;
    this.ns = this.demo ? 'ruch.demo.' : 'ruch.';
    this.dane = uzupelnij(czytajLS(this.ns + 'dane', null));
    this.kolejka = this.demo ? [] : czytajLS(this.ns + 'kolejka', []);
    this.status = this.demo ? 'demo' : 'laczenie';
    this.wysylanie = false;
  }
  zapisz() { zapiszLS(this.ns + 'dane', this.dane); }
  // Zdjęcia w kolejce zajmują miejsce. Gdy telefon go nie ma, kolejka zostaje zapisana bez nich: posiłek
  // nie ginie, najwyżej szacunek idzie z samego opisu.
  zapiszKolejke() {
    try { localStorage.setItem(this.ns + 'kolejka', JSON.stringify(this.kolejka)); } catch (e) {
      zapiszLS(this.ns + 'kolejka', this.kolejka.map(op => { const o = Object.assign({}, op); delete o.zdjecie; return o; }));
    }
  }
  async wczytaj() {
    if (this.demo) {
      if (!this.dane) { this.dane = daneDemo(); this.zapisz(); }
      return uzupelnij(this.dane);
    }
    try {
      const r = await fetch(this.api + '?action=load&key=' + encodeURIComponent(this.klucz));
      const j = await r.json();
      if (!j.ok) throw new Error(j.blad || 'Błąd serwera');
      this.dane = { wpisy: j.wpisy || [], testy: j.testy || [], ustawienia: j.ustawienia || {}, progi: j.progi || [], jedzenie: j.jedzenie || [], waga: j.waga };
      for (const op of this.kolejka) this.zastosuj(op);
      this.zapisz();
      this.status = 'ok';
    } catch (e) {
      this.status = 'offline';
      this.ostatniBlad = String(e.message || e);
      if (!this.dane) this.dane = { wpisy: [], testy: [], ustawienia: {}, progi: [], jedzenie: [] };
    }
    this.wyslij();
    return this.dane;
  }
  zastosuj(op) {
    const d = this.dane;
    const wpis = () => d.wpisy.find(x => x.id === op.id);
    const test = () => d.testy.find(x => x.id === op.id);
    if (op.action === 'add' && !d.wpisy.some(w => w.id === op.wpis.id)) d.wpisy.push(op.wpis);
    if (op.action === 'undo' && wpis()) wpis().cofniety = true;
    if (op.action === 'restore' && wpis()) wpis().cofniety = false;
    if (op.action === 'update' && wpis()) Object.assign(wpis(), op.zmiany);
    if (op.action === 'test' && !d.testy.some(t => t.id === op.test.id)) d.testy.push(op.test);
    if (op.action === 'delete_test' && test()) test().usuniety = true;
    if (op.action === 'restore_test' && test()) test().usuniety = false;
    const posilek = () => d.jedzenie.find(x => x.id === op.id);
    if (op.action === 'food_add' && !d.jedzenie.some(p => p.id === op.posilek.id)) d.jedzenie.push(Object.assign({}, op.posilek));
    if (op.action === 'food_update' && posilek()) {
      const przed = Object.assign({}, posilek());
      Object.assign(posilek(), op.zmiany, 'opis' in op.zmiany ? { zalozenia: '' } : {});
      if (czekaNaSzacunek(op)) Object.assign(posilek(), { kcal: null, zrodlo: 'czeka', zalozenia: '' }, pustySklad());
      // Ręczna poprawka kcal: skład proporcjonalnie, tak samo jak liczy arkusz.
      else if ('kcal' in op.zmiany && maWartosc(przed.bialko_g)) Object.assign(posilek(), dopasujSklad(SKLAD_ZAPIS.map(k => przed[k]), op.zmiany.kcal));
    }
    const pomiar = () => (d.waga || []).find(x => x.id === op.id);
    if (op.action === 'weight_add' && d.waga && !d.waga.some(w => w.id === op.pomiar.id)) d.waga.push(op.pomiar);
    if (op.action === 'weight_delete' && pomiar()) pomiar().usuniety = true;
    if (op.action === 'weight_restore' && pomiar()) pomiar().usuniety = false;
    if (op.action === 'food_delete' && posilek()) posilek().usuniety = true;
    if (op.action === 'food_restore' && posilek()) posilek().usuniety = false;
  }
  // Wynik szacunku z odpowiedzi skryptu (albo udawany w demo) trafia do posiłku na telefonie.
  przyjmijPosilek(p) {
    const x = this.dane.jedzenie.find(y => y.id === p.id);
    if (!x) return;
    const czekal = x.zrodlo === 'czeka';
    Object.assign(x, { kcal: p.kcal, zrodlo: p.zrodlo, zalozenia: p.zalozenia });
    SKLAD_ZAPIS.forEach(k => { if (k in p) x[k] = p[k]; });
    if (p.opis) x.opis = p.opis;
    this.zapisz();
    if (czekal) poSzacunku(x);
  }
  wykonaj(op) {
    this.zastosuj(op);
    this.zapisz();
    if (this.demo) {
      // W demo nie ma modelu: przykładowa liczba po chwili, żeby dało się przejść całą ścieżkę.
      if (czekaNaSzacunek(op)) {
        const id = op.action === 'food_add' ? op.posilek.id : op.id;
        const opis = op.bezOpisu ? 'Obiad ze zdjęcia (demo)' : '';
        setTimeout(() => this.przyjmijPosilek(Object.assign({ id, kcal: 500, zrodlo: 'ai', zalozenia: 'Tryb demo: liczba przykładowa, bez modelu AI.', opis }, dopasujSklad([25, 55, 20], 500))), 600);
      } else if (op.action === 'food_add' && !maWartosc(op.posilek.bialko_g)) {
        // Kcal wpisane ręcznie: w demo skład z typowych proporcji (20% białka, 50% węglowodanów, 30% tłuszczu).
        const x = this.dane.jedzenie.find(y => y.id === op.posilek.id);
        if (x) { Object.assign(x, dopasujSklad([5, 12.5, 3.33], x.kcal)); this.zapisz(); }
      }
      return;
    }
    this.kolejka.push(op);
    this.zapiszKolejke();
    this.wyslij();
  }
  // Wskazówki z 7 albo 30 dni. Bez kolejki: bez sieci nie ma czego pokazać, więc błąd idzie do komunikatu.
  async wskazowki(dni) {
    if (this.demo) {
      await new Promise(r => setTimeout(r, 600));
      return { dni, posilkow: this.dane.jedzenie.filter(p => !p.usuniety).length, srednia: null, ts: new Date().toISOString(), demo: true,
        dobre: ['Tryb demo: przykładowe wskazówki, bez modelu AI.', 'Śniadania zapisane codziennie, więc dzień ma mocny start.'],
        mniej: ['Kebab na mieście dwa razy w tygodniu: jeden zamieniony na kanapki z domu to około 600 kcal mniej.'],
        na_tydzien: 'Kolacja przed 20:00 przez trzy dni w tygodniu.' };
    }
    let j;
    try {
      const r = await fetch(this.api, { method: 'POST', body: JSON.stringify({ action: 'wskazowki', dni, key: this.klucz }) });
      j = await r.json();
    } catch (e) {
      throw new Error('Brak połączenia z arkuszem. Spróbuj, gdy będzie sieć.');
    }
    if (!j.ok) throw new Error(j.blad || 'Błąd serwera');
    return j.wskazowki;
  }
  async wyslij() {
    if (this.demo || this.wysylanie || !this.kolejka.length) { odswiezStatus(); return; }
    this.wysylanie = true;
    try {
      while (this.kolejka.length) {
        const op = this.kolejka[0];
        const r = await fetch(this.api, { method: 'POST', body: JSON.stringify(Object.assign({}, op, { key: this.klucz })) });
        const j = await r.json();
        if (!j.ok) throw new Error(j.blad || 'Błąd serwera');
        this.kolejka.shift();
        this.zapiszKolejke();
        if (j.posilek) this.przyjmijPosilek(j.posilek);
      }
      this.status = 'ok';
    } catch (e) {
      this.status = 'offline';
      this.ostatniBlad = String(e.message || e);
    } finally {
      this.wysylanie = false;
      odswiezStatus();
    }
  }
}

/* ---------- Stan aplikacji ---------- */

// Link z kluczem zapisuje konto w telefonie. Druga osoba ma własny arkusz, więc jej link niesie też adres skryptu (api).
// Adres tylko z script.google.com (na komputerze testowym z localhost) i tylko razem z kluczem: obcy link nie przekieruje
// klucza z telefonu na cudzy serwer. Wynik: 'nowe' po zmianie konta, 'kolejka', gdy niewysłane wpisy wstrzymały zmianę.
const ADRES_SKRYPTU = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;
function przyjmijLink(p) {
  const klucz = p.get('key');
  if (!klucz) return null;
  const api = p.get('api') || '';
  const testowy = location.hostname === 'localhost' && /^http:\/\/localhost:\d+\/[\w-]+$/.test(api);
  if (api && !ADRES_SKRYPTU.test(api) && !testowy) return null;
  if (api === czytajLS('ruch.api', '') && klucz === czytajLS('ruch.klucz', '')) return null;
  // Inne konto: dane poprzedniego znikają z telefonu (zostają w jego arkuszu), a jego niewysłane wpisy nie mogą trafić do nowego arkusza.
  if (czytajLS('ruch.kolejka', []).length) return 'kolejka';
  ['ruch.dane', 'ruch.kolejka', 'ruch.wskazowki'].forEach(k => { try { localStorage.removeItem(k); } catch (e) { /* tryb prywatny */ } });
  zapiszLS('ruch.api', api);
  zapiszLS('ruch.klucz', klucz);
  return 'nowe';
}

const parametry = new URLSearchParams(location.search);
const zmianaKonta = przyjmijLink(parametry);
const magazyn = new Magazyn(czytajLS('ruch.api', '') || (window.APP_CONFIG || {}).api, czytajLS('ruch.klucz', ''), parametry.get('demo') === '1');

const stan = {
  ekran: 'jedzenie',
  spacerPlus: false,
  komunikatTestu: '',
  szkicTestu: {}, // wpisane, jeszcze niezapisane wartości testu
  szkicPosilku: {}, // to samo dla formularza posiłku
  szkicWagi: '', // wpisana, jeszcze niezapisana waga
  edycjaPosilku: null, // id posiłku z otwartą poprawką w dzienniku
  zdjeciePosilku: null, // { podglad, dane }: zmniejszone zdjęcie czekające na zapis posiłku, tylko w pamięci
  rozwinieteDni: new Set(), // poprzednie dni rozwinięte w dzienniku (początek dnia w ms); przeżywają odświeżenie
  wskazowkiOtwarte: false, // sekcja "Wskazówki AI" rozwinięta
  wskazowkiLiczy: null, // 7 albo 30, gdy model właśnie czyta posiłki
  rozwinieteTygodnie: new Set(), // bloki 7 dni w "Wcześniej" rozwinięte w dzienniku (ostatni dzień bloku w ms)
  ostatniKlik: null, // { typ, czas }: chroni przed przypadkowym podwójnym dotknięciem tego samego kafelka
  przekazanieEtapu: false // jeden render po zamknięciu etapu: zamknięty segment zwija się, nowy przejmuje miejsce
};
// Ostatnio pokazane wartości pasków i liczb: z nich startuje animacja przyrostu.
const pamiec = { szer: {}, licz: {} };
let K = DOMYSLNE;

function aktywne() { return magazyn.dane.wpisy.filter(w => !w.cofniety); }
function aktywneTesty() { return magazyn.dane.testy.filter(t => !t.usuniety).sort((a, b) => new Date(a.data) - new Date(b.data)); }

function najlepszy(sciezka) {
  let v = null;
  for (const t of aktywneTesty()) if (maWartosc(t[sciezka.id]) && (v == null || Number(t[sciezka.id]) > v)) v = Number(t[sciezka.id]);
  return { v: v != null ? v : sciezka.start, zTestu: v != null };
}
function ostatni(sciezka) {
  const t = aktywneTesty().reverse().find(t => maWartosc(t[sciezka.id]));
  return t ? Number(t[sciezka.id]) : sciezka.start;
}

function liczniki() {
  const a = aktywne();
  const pasek = suma(a, 'kcal_do_paska');
  const odTygodnia = poczatekTygodnia(new Date());
  const tydzien = a.filter(w => new Date(w.ts) >= odTygodnia);
  const odPoprzedniego = dodajDni(odTygodnia, -7);
  const poprzedni = a.filter(w => { const t = new Date(w.ts); return t >= odPoprzedniego && t < odTygodnia; });
  const etapow = Math.round(K.cel_kcal / K.etap_kcal);
  const zamkniete = Math.min(Math.floor(pasek / K.etap_kcal), etapow);
  const etapNr = Math.min(zamkniete + 1, etapow);
  const wEtapie = Math.min(pasek - (etapNr - 1) * K.etap_kcal, K.etap_kcal);
  const odDzis = poczatekDnia(new Date());
  const pasekPrzedDzis = suma(a.filter(w => new Date(w.ts) < odDzis), 'kcal_do_paska');
  return {
    pasek, etapNr, etapow, zamkniete, wEtapie,
    procentEtapu: Math.floor(100 * wEtapie / K.etap_kcal),
    zamknieteDzis: zamkniete - Math.min(Math.floor(pasekPrzedDzis / K.etap_kcal), etapow),
    ostatniTs: a.reduce((m, w) => (!m || new Date(w.ts) > new Date(m) ? w.ts : m), null),
    poprzedniKcal: suma(poprzedni, 'kcal_do_paska'),
    tydzienKcal: suma(tydzien, 'kcal_do_paska'),
    tydzienSila: sumaF(tydzien, kcalSily),
    tydzienWytrz: sumaF(tydzien, kcalWytrz),
    sila: sumaF(a, kcalSily),
    wytrz: sumaF(a, kcalWytrz)
  };
}

/* ---------- Wykresy (SVG) ---------- */

function wykresNarastajacy() {
  const a = aktywne().slice().sort((x, y) => new Date(x.ts) - new Date(y.ts));
  if (!a.length) return '<p class="drobny pusty-wykres">Tu narysuje się twoja droga do celu. Wystarczy pierwszy wpis.</p>';
  const dzis = poczatekDnia(new Date());
  let start = poczatekDnia(new Date(a[0].ts));
  if ((dzis - start) / 864e5 < 13) start = dodajDni(dzis, -13);
  const dni = Math.round((dzis - start) / 864e5) + 1;
  const punkty = [];
  let narastajaco = 0, i = 0;
  for (let d = 0; d < dni; d++) {
    const koniec = dodajDni(start, d + 1);
    while (i < a.length && new Date(a[i].ts) < koniec) { narastajaco += Number(a[i].kcal_do_paska) || 0; i++; }
    punkty.push(narastajaco);
  }
  const W = 340, H = 112, L = 54, R = 6, T = 10, B = 20; // L mieści "0,5 kg" w cyfrach o stałej szerokości
  const ymax = (Math.floor(narastajaco / K.etap_kcal) + 1) * K.etap_kcal;
  const x = d => L + (W - L - R) * (dni === 1 ? 1 : d / (dni - 1));
  const y = v => T + (H - T - B) * (1 - v / ymax);
  let linie = '';
  for (let e = 1; e * K.etap_kcal <= ymax; e++) {
    const yy = y(e * K.etap_kcal).toFixed(1);
    linie += `<line class="linia-etapu" x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}"/>` +
      `<text x="${L - 6}" y="${Number(yy) + 4}" text-anchor="end">${fmtW(e * 0.5)} kg</text>`;
  }
  const sciezka = punkty.map((v, d) => (d ? 'L' : 'M') + x(d).toFixed(1) + ' ' + y(v).toFixed(1)).join(' ');
  const pole = sciezka + ` L${x(dni - 1).toFixed(1)} ${y(0)} L${x(0).toFixed(1)} ${y(0)} Z`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Droga do celu od ${ddmm(start)}: ${fmt(narastajaco)} kcal">
    <g aria-hidden="true">
      <line class="os" x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}"/>
      <text x="${L - 6}" y="${y(0) + 4}" text-anchor="end">0</text>
      ${linie}
      <path class="pole-wykresu" d="${pole}"/>
      <path class="linia-wykresu" d="${sciezka}"/>
      <circle class="punkt-dzis" cx="${x(dni - 1).toFixed(1)}" cy="${y(narastajaco).toFixed(1)}" r="4"/>
      <text x="${L}" y="${H - 4}">${ddmm(start)}</text>
      <text x="${W - R}" y="${H - 4}" text-anchor="end">dziś</text>
    </g>
  </svg>`;
}

function wykresTygodni() {
  const a = aktywne();
  const teraz = poczatekTygodnia(new Date());
  const tygodnie = [3, 2, 1, 0].map(n => {
    const od = dodajDni(teraz, -7 * n), do_ = dodajDni(od, 7);
    const w = a.filter(x => { const t = new Date(x.ts); return t >= od && t < do_; });
    return { od, sila: sumaF(w, kcalSily), wytrz: sumaF(w, kcalWytrz), biezacy: n === 0 };
  });
  // Cztery puste kolumny pod linią celu wyglądają jak przerwana seria. Zamiast nich: co zostało.
  if (tygodnie.every(t => !(t.sila + t.wytrz))) {
    return a.length
      ? `<p class="pusty-wykres">Ostatnie 4 tygodnie bez wpisów. Od początku zebrane: <strong>${fmt(suma(a, 'kcal_do_paska'))} kcal</strong>, nic z tego nie przepadło. Pierwszy wpis narysuje nowy słupek.</p>`
      : '<p class="drobny pusty-wykres">Tu staną słupki z ostatnich 4 tygodni.</p>';
  }
  const W = 340, H = 170, L = 4, R = 46, T = 18, B = 20; // prawy margines na etykietę celu
  const ymax = Math.max(K.cel_tydzien_kcal, ...tygodnie.map(t => t.sila + t.wytrz)) * 1.12;
  const y = v => T + (H - T - B) * (1 - v / ymax);
  const szer = (W - L - R) / 4;
  const slupek = szer * 0.56;
  let s = '';
  tygodnie.forEach((t, i) => {
    const x0 = L + i * szer + (szer - slupek) / 2;
    const hS = y(0) - y(t.sila), hW = y(0) - y(t.wytrz);
    s += `<rect x="${x0.toFixed(1)}" y="${(y(0) - hS).toFixed(1)}" width="${slupek.toFixed(1)}" height="${hS.toFixed(1)}" fill="var(--sila)" rx="2"/>`;
    s += `<rect x="${x0.toFixed(1)}" y="${(y(0) - hS - hW).toFixed(1)}" width="${slupek.toFixed(1)}" height="${hW.toFixed(1)}" fill="var(--wytrz)" rx="2"/>`;
    s += `<text x="${(x0 + slupek / 2).toFixed(1)}" y="${(y(0) - hS - hW - 5).toFixed(1)}" text-anchor="middle">${t.sila + t.wytrz ? fmt(t.sila + t.wytrz) : ''}</text>`;
    s += `<text x="${(x0 + slupek / 2).toFixed(1)}" y="${H - 4}" text-anchor="middle">${t.biezacy ? 'ten tydzień' : 'od ' + ddmm(t.od)}</text>`;
  });
  const yp = y(K.cel_tydzien_kcal).toFixed(1);
  const opis = tygodnie.map(t => `${t.biezacy ? 'ten tydzień' : 'od ' + ddmm(t.od)}: ${fmt(t.sila + t.wytrz)}`).join(', ');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Kcal w ostatnich 4 tygodniach przy celu ${fmt(K.cel_tydzien_kcal)}: ${opis}">
    <g aria-hidden="true">
      <line class="os" x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}"/>
      ${s}
      <line class="linia-puli" x1="${L}" x2="${W - R}" y1="${yp}" y2="${yp}"/>
      <text x="${W - R + 4}" y="${Number(yp) - 2}">cel</text>
      <text x="${W - R + 4}" y="${Number(yp) + 11}">${fmt(K.cel_tydzien_kcal)}</text>
    </g>
  </svg>
  <div class="legenda"><span><i class="kropka-sila"></i>Siła</span><span><i class="kropka-wytrz"></i>Wytrzymałość</span></div>`;
}

/* ---------- Ekrany ---------- */

function zestawDomowy() {
  const s = id => K.sciezki.find(x => x.id === id);
  const deskaMax = ostatni(s('deska_s'));
  return {
    pompki: Math.max(1, Math.round(0.6 * ostatni(s('pompki')))),
    przysiady: Math.max(1, Math.round(0.6 * ostatni(s('przysiady')))),
    deska: deskaMax ? Math.max(10, Math.round(0.6 * deskaMax / 5) * 5) : 20
  };
}

function kafelkiHtml() {
  return KOLEJNOSC_TYPOW.map(typ => {
    const t = K.typy[typ];
    const plus = typ === 'spacer' && stan.spacerPlus;
    const kcal = policzWpis(typ, { plus }, K).kcal_do_paska;
    const opis = typ === 'spacer' ? (t.minuty + (plus ? t.dodatek.minuty : 0)) + ' min' : t.opis;
    const rodzaj = t.sila === 1 ? 'sila' : t.sila === 0 ? 'wytrz' : 'obie';
    const rodzajTxt = { sila: 'Siła', wytrz: 'Wytrzymałość', obie: 'Siła i wytrzymałość' }[rodzaj];
    let opcja = '';
    if (typ === 'spacer') opcja = `<button type="button" class="kafelek-opcja" data-opcja="plus" aria-pressed="${stan.spacerPlus}">+15 min</button>`;
    if (typ === 'dom') opcja = `<button type="button" class="kafelek-opcja" data-opcja="zestaw" aria-haspopup="dialog" aria-label="Pokaż zestaw">Zestaw</button>`;
    return `<div class="kafelek kafelek-${rodzaj}">
      <button type="button" class="kafelek-zapis" data-typ="${typ}" aria-label="Zapisz: ${esc(t.nazwa)}, ${esc(opis)}, ${fmt(kcal)} kcal, ${rodzajTxt}">
        <span class="kafelek-nazwa">${esc(t.nazwa)}</span>
        <span class="kafelek-opis">${esc(opis)}</span>
        <span class="kafelek-punkty">+${fmt(kcal)}<small> kcal</small></span>
      </button>${opcja}</div>`;
  }).join('');
}

// Okładka ekranu: zielony pasek z nazwą ekranu i dzisiejszą datą, jak okładka książeczki.
function okladka(tytul) {
  const d = new Date();
  const data = d.toLocaleDateString('pl-PL', { weekday: 'short' }).replace('.', '') + ' ' + ddmm(d);
  return `<header class="okladka"><h1>${tytul}</h1><span class="okladka-data">${data}</span></header>`;
}

const szerokosc = (v, max) => Math.max(0, Math.min(100, 100 * v / max)).toFixed(2) + '%';

// Pasek celu z 10 segmentów. Zamknięte etapy zostają pełne, a bieżący jest szeroki,
// żeby dzienny przyrost było widać. Nic na tym pasku nie wraca do zera.
function torEtapow(l) {
  const koniec = l.zamkniete >= l.etapow;
  const przekazanie = stan.przekazanieEtapu && !koniec;
  let s = '';
  for (let i = 1; i <= l.etapow; i++) {
    if (i <= l.zamkniete) s += `<span class="etap-seg zamkniety${przekazanie && i === l.zamkniete ? ' zwija-sie' : ''}"></span>`;
    else if (i === l.etapNr) s += `<span class="etap-seg biezacy${przekazanie ? ' rozwija-sie' : ''}"><span class="wypelnienie" data-anim="etap" style="width:${szerokosc(l.wEtapie, K.etap_kcal)}"></span></span>`;
    else s += '<span class="etap-seg"></span>';
  }
  return `<div class="tor-etapy${koniec ? ' pelny' : ''}" role="progressbar" aria-label="Droga do celu" aria-valuemin="0" aria-valuemax="${K.cel_kcal}" aria-valuenow="${l.pasek}" aria-valuetext="Zamknięte etapy: ${l.zamkniete} z ${l.etapow}${koniec ? '' : `, bieżący etap: ${l.procentEtapu}%`}">${s}</div>`;
}

// Zdanie pod paskiem tygodnia na dołki: pusty start, poniedziałkowe zero, powrót po przerwie.
function notkaTygodnia(l) {
  const krok = `${K.typy.mikro.nazwa}: +${fmt(policzWpis('mikro', {}, K).kcal_do_paska)} kcal`;
  if (!l.ostatniTs) return bezSierot(`Pierwszy wpis może być mały. ${krok}.`);
  const dniPrzerwy = Math.round((poczatekDnia(new Date()) - poczatekDnia(new Date(l.ostatniTs))) / 864e5);
  if (dniPrzerwy > 7) return bezSierot(`Ostatni ruch ${dniPrzerwy} dni temu. Nic nie przepadło: ${fmt(l.pasek)} kcal zostaje. Wystarczy ${krok}.`);
  return l.tydzienKcal === 0 ? bezSierot(`Na start wystarczy ${krok}.`) : '';
}

// Prawa strona nagłówka tygodnia. Wynik poprzedniego tygodnia tylko w poniedziałek, wtorek albo przy zerze,
// żeby w środku tygodnia porównanie nie zniechęcało. Stoi w nagłówku, a nie w osobnym zdaniu,
// bo każdy dodatkowy wiersz spycha kafelki pod pasek zakładek.
function etykietaTygodnia(l) {
  const poczatekTyg = (new Date().getDay() + 6) % 7 < 2; // poniedziałek albo wtorek
  if (l.poprzedniKcal > 0 && (poczatekTyg || l.tydzienKcal === 0)) return `poprzedni: ${fmt(l.poprzedniKcal)} kcal${l.poprzedniKcal >= K.cel_tydzien_kcal ? ', <span class="pieczatka pieczatka-mala">cel zrobiony</span>' : ''}`;
  const ponad = l.tydzienKcal - K.cel_tydzien_kcal;
  return ponad > 0 ? '+' + fmt(ponad) + ' ponad cel' : 'cel ' + fmt(K.cel_tydzien_kcal) + ' kcal';
}

function ekranStart() {
  const l = liczniki();
  const naCel = Math.max(K.cel_tydzien_kcal, l.tydzienKcal);
  const kg = l.pasek / KCAL_NA_KG;
  const koniec = l.zamkniete >= l.etapow;
  const notka = notkaTygodnia(l);
  // W dniu zamknięcia etapu zdanie "Dziś" zastępuje wiersz całej drogi (oba mówią o kilogramach),
  // żeby karta nie urosła i kafelki zostały nad paskiem zakładek.
  const dzisEtap = l.zamknieteDzis > 0 && !koniec;
  return `<div class="status" id="status"></div>
  ${okladka('Ruch')}
  <section class="karta karta-cel" id="karta-cel" aria-labelledby="naglowek-cel">
    <div class="pasek-naglowek">
      <h2 class="naglowek-karty" id="naglowek-cel">${koniec ? 'Cel 5 kg osiągnięty' : `Etap ${l.etapNr} z ${l.etapow}`}</h2>
      <span class="procent" data-licz="procent" data-wartosc="${l.procentEtapu}" data-sufiks="%">${l.procentEtapu}%</span>
    </div>
    <p class="wiersz-liczby"><span class="liczba-duza" data-licz="etap" data-wartosc="${l.wEtapie}">${fmt(l.wEtapie)}</span> <span class="drobny">/ ${fmt(K.etap_kcal)} kcal do 0,5 kg</span></p>
    ${torEtapow(l)}
    ${dzisEtap ? `<p class="notka notka-ok">${bezSierot(`Dziś: etap ${l.zamkniete} zamknięty, ekwiwalent ${fmtW(l.zamkniete * 0.5)} kg za tobą.`)}</p>` : ''}
    <div class="wykres wykres-cel">${wykresNarastajacy()}</div>
    ${dzisEtap ? '' : `<p class="drobny">Cała droga do 5 kg: ${fmt(l.pasek)} z ${fmt(K.cel_kcal)} kcal${kg >= 0.1 ? `, ekwiwalent ok. ${fmt(kg, 1)} kg` : ''}</p>`}
  </section>
  <section class="karta" id="karta-tydzien" aria-labelledby="naglowek-tydzien">
    <div class="pasek-naglowek">
      <h2 class="naglowek-karty" id="naglowek-tydzien">Ten tydzień</h2>
      <span class="drobny" id="etykieta-tygodnia">${etykietaTygodnia(l)}</span>
    </div>
    ${l.tydzienKcal >= K.cel_tydzien_kcal ? '<span class="pieczatka" id="pieczatka-tygodnia">Cel tygodnia zrobiony</span>' : ''}
    <p class="wiersz-liczby"><span class="liczba-duza" data-licz="tydzien" data-wartosc="${l.tydzienKcal}">${fmt(l.tydzienKcal)}</span> <span class="drobny">/ ${fmt(K.cel_tydzien_kcal)} kcal</span></p>
    <div class="tor" role="progressbar" aria-label="Cel tygodnia" aria-valuemin="0" aria-valuemax="${K.cel_tydzien_kcal}" aria-valuenow="${l.tydzienKcal}">
      <span class="seg-sila" data-anim="tydz-sila" style="width:${szerokosc(l.tydzienSila, naCel)}"></span><span class="seg-wytrz" data-anim="tydz-wytrz" style="width:${szerokosc(l.tydzienWytrz, naCel)}"></span>
    </div>
    ${l.tydzienKcal ? `<div class="legenda"><span><i class="kropka-sila"></i>Siła ${fmt(l.tydzienSila)}</span><span><i class="kropka-wytrz"></i>Wytrzymałość ${fmt(l.tydzienWytrz)}</span></div>` : ''}
    ${notka ? `<p class="notka" id="notka-tygodnia">${notka}</p>` : ''}
  </section>
  <h2 class="tylko-czytnik">Zapisz ruch</h2>
  <div class="kafelki">${kafelkiHtml()}</div>
  <h2 class="sekcja">Ostatnie 4 tygodnie (kcal)</h2>
  <div class="karta wykres" id="wykres-tygodni">${wykresTygodni()}</div>`;
}

function ekranDrzewko() {
  const l = liczniki();
  const razem = l.sila + l.wytrz || 1;
  const karty = K.sciezki.map(s => {
    const { v, zTestu } = najlepszy(s);
    const zdobyte = s.progi.map(p => zTestu && v >= p);
    const nast = zdobyte.indexOf(false);
    let wezly = '';
    s.progi.forEach((p, i) => {
      if (i) wezly += `<span class="lacznik ${zdobyte[i] ? 'zdobyty' : ''}"></span>`;
      wezly += `<span class="prog ${zdobyte[i] ? 'zdobyty' : ''} ${i === nast && v != null ? 'nastepny' : ''}"><span class="prog-kropka"></span><span class="prog-wartosc">${fmtW(p)}</span></span>`;
    });
    let stanTxt;
    if (v == null) stanTxt = 'Do zmierzenia w teście';
    else {
      const wynik = zTestu ? `Wynik ${fmtW(v)} ${s.jednostka}` : `Start z planu: ${fmtW(v)} ${s.jednostka}`;
      stanTxt = nast === -1 ? `${wynik} · wszystkie progi zdobyte` : `${wynik} · do progu ${fmtW(s.progi[nast])} brakuje ${fmtW(s.progi[nast] - v)}`;
    }
    const zdobytych = zdobyte.filter(Boolean).length;
    return `<section class="karta" aria-label="${esc(s.nazwa)}: ${zdobytych} z ${s.progi.length} progów">
      <div class="sciezka-naglowek"><h3>${esc(s.nazwa)}</h3><span class="drobny">${esc(s.opis)}</span></div>
      <div class="progi" aria-hidden="true">${wezly}</div>
      <p class="drobny">${stanTxt}</p>
    </section>`;
  }).join('');
  return `${okladka('Drzewko')}
  <section class="karta" aria-label="Indeksy">
    <div class="indeksy">
      <div><div class="indeks-nazwa">Siła</div><div class="liczba-duza kolor-sila">${fmt(l.sila)}</div></div>
      <div><div class="indeks-nazwa">Wytrzymałość</div><div class="liczba-duza kolor-wytrz">${fmt(l.wytrz)}</div></div>
    </div>
    <div class="tor" aria-hidden="true"><span class="seg-sila" style="width:${szerokosc(l.sila, razem)}"></span><span class="seg-wytrz" style="width:${szerokosc(l.wytrz, razem)}"></span></div>
    <p class="drobny">Kcal zebrane od początku. Siłę budują zestaw domowy i siłownia, wytrzymałość spacery.</p>
  </section>
  <h2 class="sekcja">Progi (wyniki z testu miesięcznego)</h2>
  ${karty}`;
}

// Linia kolejnych pomiarów ({ ts, v }) na osi czasu: obwód pasa i średnie tygodniowe wagi.
// Skala obejmuje pomiary z zapasem, nie zero: zmiana o kilogram na osi od zera byłaby niewidoczna.
function wykresPomiarow(pkt, zapas, opis) {
  const W = 340, H = 120, L = 36, R = 18, T = 10, B = 20; // prawy margines mieści połowę daty pod ostatnim punktem
  const v = pkt.map(p => p.v), t = pkt.map(p => new Date(p.ts).getTime());
  const mn = Math.floor(Math.min(...v) - zapas), mx = Math.ceil(Math.max(...v) + zapas);
  const x = i => L + (W - L - R) * (t[i] - t[0]) / (t[t.length - 1] - t[0] || 1);
  const y = c => T + (H - T - B) * (1 - (c - mn) / (mx - mn));
  const d = v.map((c, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(c).toFixed(1)).join(' ');
  // Data pod punktem tylko tam, gdzie nie wchodzi na sąsiednią; ostatnia zawsze.
  let zajete = -Infinity;
  const kropki = v.map((c, i) => {
    const ostatnia = i === v.length - 1;
    const data = ostatnia || (x(i) - zajete >= 44 && x(v.length - 1) - x(i) >= 44);
    if (data) zajete = x(i);
    return `<circle class="punkt-dzis" cx="${x(i).toFixed(1)}" cy="${y(c).toFixed(1)}" r="3"/>${data ? `<text x="${x(i).toFixed(1)}" y="${H - 4}" text-anchor="middle">${ddmm(new Date(t[i]))}</text>` : ''}`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${opis}">
    <g aria-hidden="true">
      <text x="${L - 6}" y="${y(mx) + 4}" text-anchor="end">${mx}</text><text x="${L - 6}" y="${y(mn) + 4}" text-anchor="end">${mn}</text>
      <path class="linia-wykresu" d="${d}"/>${kropki}
    </g>
  </svg>`;
}

function wykresPasa() {
  const t = aktywneTesty().filter(x => maWartosc(x.pas_cm));
  if (!t.length) return '<p class="drobny">Obwód pasa pojawi się po pierwszym pomiarze.</p>';
  if (t.length === 1) return `<p>Obwód pasa: <strong>${fmt(Number(t[0].pas_cm), 1)} cm</strong> <span class="drobny">(${ddmm(new Date(t[0].data))}, pierwszy pomiar)</span></p>`;
  const v = t.map(x => Number(x.pas_cm));
  const zmiana = v[v.length - 1] - v[0];
  return `<p class="nad-wykresem">Obwód pasa: <strong>${fmt(v[v.length - 1], 1)} cm</strong> <span class="drobny">(${zmiana <= 0 ? '' : '+'}${fmt(zmiana, 1)} cm od pierwszego pomiaru)</span></p>
  ${wykresPomiarow(t.map((x, i) => ({ ts: x.data, v: v[i] })), 2, `Obwód pasa w kolejnych pomiarach: ${v.map(c => fmt(c, 1)).join(', ')} cm`)}`;
}

function listaTestow() {
  const t = aktywneTesty().reverse();
  if (!t.length) return '';
  const opis = test => POLA_TESTU.filter(p => maWartosc(test[p.id])).map(p => `${p.etykieta.split(',')[0]} ${fmtW(Number(test[p.id]))}`).join(' · ');
  return `<h2 class="sekcja">Zapisane testy</h2><div class="karta">${t.map(test => `
    <div class="wpis">
      <div class="wpis-opis"><strong>${ddmm(new Date(test.data))}</strong><br><span class="drobny">${esc(opis(test))}</span></div>
      <button type="button" class="przycisk-maly" data-usun-test="${esc(test.id)}">Usuń</button>
    </div>`).join('')}</div>`;
}

function ekranTest() {
  const t = aktywneTesty();
  const ost = t[t.length - 1];
  let kiedy = 'Pierwszy test: zmierz punkt startowy.';
  if (ost) {
    const nast = dodajDni(poczatekDnia(new Date(ost.data)), DNI_MIEDZY_TESTAMI);
    kiedy = nast > new Date()
      ? `Ostatni test: ${ddmm(new Date(ost.data))}. Następny od ${ddmm(nast)}.`
      : `Ostatni test: ${ddmm(new Date(ost.data))}. Czas na kolejny.`;
  }
  // type="text" zamiast "number": polska klawiatura iPhone'a wstawia przecinek, który pole liczbowe odrzuca.
  const pole = p => {
    const s = K.sciezki.find(x => x.id === p.id);
    const poprzedni = s ? ostatni(s) : (aktywneTesty().reverse().find(x => maWartosc(x[p.id])) || {})[p.id];
    // Ostatni wynik w etykiecie, nie w polu: jako placeholder wyglądał jak już wpisana wartość.
    const podpowiedz = maWartosc(poprzedni) ? ` <span class="ostatnio">·&nbsp;ostatnio&nbsp;${fmtW(Number(poprzedni))}</span>` : '';
    // Szkic ze stanu: przejście na inną zakładkę i powrót nie kasuje wpisanych wartości.
    return `<label class="pole"><span>${p.etykieta}${podpowiedz}</span><input type="text" inputmode="decimal" autocomplete="off" name="${p.id}" value="${esc(stan.szkicTestu[p.id] || '')}" aria-describedby="blad-${p.id}"><span class="pole-blad" id="blad-${p.id}"></span></label>`;
  };
  return `${okladka('Test miesięczny')}
  <p class="drobny podtytul">${kiedy}</p>
  <form id="formularz-testu" class="karta" novalidate>
    <div class="pola">${POLA_TESTU.filter(p => !p.silownia).map(pole).join('')}</div>
    <h2 class="sekcja">Siłownia, jeśli robisz</h2>
    <div class="pola">${POLA_TESTU.filter(p => p.silownia).map(pole).join('')}</div>
    <button class="przycisk" type="submit">Zapisz test</button>
    <div id="komunikat-testu" class="komunikat" role="status" ${stan.komunikatTestu ? '' : 'hidden'}>${esc(stan.komunikatTestu)}${stan.komunikatTestu ? ' <button type="button" class="link" data-przejdz="drzewko">Zobacz Drzewko</button>' : ''}</div>
  </form>
  <h2 class="sekcja">Efekt</h2>
  <div class="karta wykres">${wykresPasa()}</div>
  ${listaTestow()}`;
}

const NAZWA_TYPU = typ => (K.typy[typ] || { nazwa: typ }).nazwa;

function nazwaDnia(t) {
  if (t === poczatekDnia(new Date()).getTime()) return 'Dziś';
  if (t === poczatekDnia(dodajDni(new Date(), -1)).getTime()) return 'Wczoraj';
  return new Date(t).toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' });
}

function ekranHistoria() {
  const wpisy = magazyn.dane.wpisy.slice().sort((a, b) => new Date(b.ts) - new Date(a.ts)).slice(0, 120);
  if (!wpisy.length) return `${okladka('Historia')}<p class="drobny">Na razie pusto. Pierwszy wpis zrobisz kafelkiem na ekranie Ruch.</p>`;
  // Saldo po każdym wpisie: suma kcal do paska od początku, jak w książeczce. Cofnięte nie zmieniają salda.
  const saldo = new Map(), etapy = new Map();
  let narastajaco = 0;
  for (const w of aktywne().slice().sort((a, b) => new Date(a.ts) - new Date(b.ts))) {
    const przed = Math.floor(narastajaco / K.etap_kcal);
    narastajaco += Number(w.kcal_do_paska) || 0;
    saldo.set(w.id, narastajaco);
    const po = Math.min(Math.floor(narastajaco / K.etap_kcal), Math.round(K.cel_kcal / K.etap_kcal));
    if (po > przed) etapy.set(w.id, po);
  }
  const grupy = new Map();
  for (const w of wpisy) {
    const d = poczatekDnia(new Date(w.ts)).getTime();
    if (!grupy.has(d)) grupy.set(d, []);
    grupy.get(d).push(w);
  }
  let html = `${okladka('Historia')}<p class="drobny podtytul">${bezSierot('Saldo to wszystkie kcal do paska od początku. Nic z niego nie znika.')}</p>
  <div class="glowka glowka-historia" aria-hidden="true"><span>Godz.</span><span>Ruch</span><span>kcal</span><span>saldo</span></div>`;
  for (const [t, lista] of grupy) {
    html += `<section class="dzien"><h2 class="sekcja">${nazwaDnia(t)}</h2><div class="karta">`;
    for (const w of lista) {
      const czas = new Date(w.ts).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
      html += `<div class="wpis ${w.cofniety ? 'cofniety' : ''}">
        <span class="wpis-czas">${czas}</span>
        <div class="wpis-opis"><strong>${esc(NAZWA_TYPU(w.typ))}</strong>${etapy.has(w.id) && !w.cofniety ? ` <span class="pieczatka pieczatka-mala">etap ${etapy.get(w.id)}</span>` : ''}
          <span class="drobny">${w.minuty} min${w.cofniety ? ' · cofnięty' : ''} · ${w.cofniety
            ? `<button type="button" class="link link-wiersz" data-przywroc="${esc(w.id)}">Przywróć</button>`
            : `<button type="button" class="link link-wiersz" data-cofnij="${esc(w.id)}">Cofnij</button>`}</span></div>
        <span class="wpis-kwota">+${fmt(w.kcal_do_paska)}</span>
        <span class="wpis-saldo" aria-label="saldo">${w.cofniety ? '' : fmt(saldo.get(w.id))}</span>
      </div>`;
    }
    html += '</div></section>';
  }
  return html;
}

/* ---------- Jedzenie: dziennik i średnia z 7 dni ----------
   Bez dziennego limitu, który codziennie wraca do zera. Średnia liczy się z pełnych dni (bez dzisiaj)
   i tylko z dni z wpisami: zapomniany dzień nie udaje głodówki, a jeden obfity przesuwa ją o 1/7. */

function aktywneJedzenie() { return magazyn.dane.jedzenie.filter(p => !p.usuniety); }
const skrot = s => s.length > 40 ? s.slice(0, 38).trimEnd() + '…' : s;
const czasWpisu = ts => new Date(ts).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });

/* ---------- Skład: białko, węglowodany, tłuszcz ----------
   Gramy szacuje model razem z kcal; arkusz skaluje je tak, że 4 x B + 4 x W + 9 x T + 7 x alkohol = kcal posiłku.
   Alkohol nie ma celu i nie wchodzi do "jest i cel", ale bez niego piwo zawyżałoby węglowodany. */

const SKLAD = ['bialko_g', 'weglowodany_g', 'tluszcz_g']; // pokazywane z celem
const SKLAD_ZAPIS = SKLAD.concat('alkohol_g'); // zapisywane w arkuszu
const KCAL_NA_G = [4, 4, 9, 7];
const NAZWY_SKLADU = { bialko_g: 'Białko', weglowodany_g: 'Węglowodany', tluszcz_g: 'Tłuszcz', alkohol_g: 'Alkohol' };
const pustySklad = () => Object.fromEntries(SKLAD_ZAPIS.map(k => [k, null]));

// Ten sam wzór co dopasujSklad_ w Kod.gs. gramy: [białko, węglowodany, tłuszcz, alkohol?].
function dopasujSklad(gramy, kcal) {
  const g = SKLAD_ZAPIS.map((_, i) => Math.max(0, Number((gramy || [])[i]) || 0));
  const energia = g.reduce((e, x, i) => e + KCAL_NA_G[i] * x, 0);
  if (!(energia > 0) || !(Number(kcal) > 0)) return {};
  return Object.fromEntries(SKLAD_ZAPIS.map((k, i) => [k, Math.round(g[i] * Number(kcal) / energia)]));
}

// Ten sam wzór co celSkladu_ w Kod.gs: białko na kg masy, tłuszcz jako % celu kcal, węglowodany reszta, co 5 g.
function celSkladu(k = K) {
  const r5 = x => Math.max(0, Math.round(x / 5) * 5);
  const b = r5(k.bialko_g_na_kg * k.masa_kg), t = r5(k.tluszcz_proc / 100 * k.cel_kcal_dzien / 9);
  return { bialko_g: b, weglowodany_g: r5((k.cel_kcal_dzien - 4 * b - 9 * t) / 4), tluszcz_g: t };
}

// Suma składu listy posiłków (z alkoholem); null, gdy żaden nie ma składu.
function skladListy(lista) {
  const z = lista.filter(p => maWartosc(p.kcal) && maWartosc(p.bialko_g));
  return z.length ? Object.fromEntries(SKLAD_ZAPIS.map(k => [k, sumaF(z, p => Number(p[k]) || 0)])) : null;
}

// Średni skład z tych samych dni co średnia kcal (7 pełnych dni do wczoraj), z dni, w których coś ma skład.
function skladHtml() {
  const cel = celSkladu();
  const wczoraj = dodajDni(poczatekDnia(new Date()), -1);
  const od = dodajDni(wczoraj, -6).getTime();
  const posilki = aktywneJedzenie().filter(p => { const t = poczatekDnia(new Date(p.ts)).getTime(); return t >= od && t <= wczoraj.getTime() && maWartosc(p.kcal); });
  const dni = new Map();
  posilki.filter(p => maWartosc(p.bialko_g)).forEach(p => { const t = poczatekDnia(new Date(p.ts)).getTime(); dni.set(t, (dni.get(t) || []).concat(p)); });
  const sr = dni.size ? Object.fromEntries(SKLAD.map(k => [k, Math.round(sumaF([...dni.values()], l => skladListy(l)[k]) / dni.size)])) : null;
  const bez = posilki.filter(p => !maWartosc(p.bialko_g)).length;
  const wiersze = SKLAD.map(k => {
    const jest = sr ? sr[k] : null;
    const skala = Math.max(jest || 0, cel[k]) * 1.15 || 1;
    const pasek = jest != null ? `<div class="tor tor-sklad" aria-hidden="true"><span class="wypelnienie" style="width:${(100 * jest / skala).toFixed(1)}%"></span><i class="znacznik-celu" style="left:${(100 * cel[k] / skala).toFixed(1)}%"></i></div>` : '';
    return `<div class="sklad-wiersz" role="group" aria-label="${NAZWY_SKLADU[k]}: ${jest != null ? jest + ' g' : 'brak danych'}, cel ${cel[k]} g">
      <span class="sklad-nazwa">${NAZWY_SKLADU[k]}</span><span class="sklad-jest">${jest != null ? fmt(jest) + '&nbsp;g' : '-'}</span><span class="sklad-cel">${fmt(cel[k])}&nbsp;g</span>${pasek}</div>`;
  }).join('');
  const opis = sr
    ? `Średnio z ${dni.size} ${odmiana(dni.size, ['dnia', 'dni', 'dni'])}, bez dzisiaj.${bez ? ` ${bez} ${odmiana(bez, ['posiłek', 'posiłki', 'posiłków'])} bez składu.` : ''} Gramy to szacunek modelu.`
    : 'Skład pojawi się, gdy model policzy posiłki z pełnych dni.';
  return `<section id="sklad"><h2 class="sekcja">Skład dnia · jest i cel</h2>
    <div class="karta"><div class="sklad-glowka" aria-hidden="true"><span></span><span>jest</span><span>cel</span></div>${wiersze}<p class="drobny">${bezSierot(opis)}</p></div></section>`;
}

/* ---------- Waga rano: średnie tygodniowe ----------
   Pojedynczy pomiar skacze o 1-2 kg przez wodę i sól, więc liczbą i wykresem jest średnia tygodnia (od poniedziałku).
   Waga nie zmienia masa_kg ani celów; służy do sprawdzenia celu kcal po kilku tygodniach. */

function aktywnaWaga() { return (magazyn.dane.waga || []).filter(w => !w.usuniety && maWartosc(w.kg)).sort((a, b) => new Date(a.ts) - new Date(b.ts)); }
const kgTxt = v => fmt(v, 1) + '\u00a0kg';
const zPomiarow = n => `z ${n} ${odmiana(n, ['pomiaru', 'pomiarów', 'pomiarów'])}`;

function tygodnieWagi() {
  const m = new Map();
  for (const w of aktywnaWaga()) {
    const t = poczatekTygodnia(new Date(w.ts)).getTime();
    m.set(t, (m.get(t) || []).concat(Number(w.kg)));
  }
  return [...m].map(([ts, kg]) => ({ ts, v: Math.round(10 * kg.reduce((s, x) => s + x, 0) / kg.length) / 10, ile: kg.length }));
}

function wagaHtml() {
  if (!magazyn.dane.waga) return '';
  const tyg = tygodnieWagi(), ost = tyg[tyg.length - 1];
  let wynik = '';
  if (ost) {
    const ktory = ost.ts === poczatekTygodnia(new Date()).getTime() ? 'ten tydzień' : 'tydzień od ' + ddmm(new Date(ost.ts));
    const r = Math.round(10 * (ost.v - tyg[0].v)) / 10;
    const zmiana = tyg.length < 2 ? '' : r === 0 ? 'Tyle samo co w pierwszym tygodniu.' : `${fmt(Math.abs(r), 1)} kg ${r < 0 ? 'mniej' : 'więcej'} niż w pierwszym tygodniu.`;
    wynik = `<p class="wiersz-liczby"><span class="liczba-duza" id="waga-srednia">${fmt(ost.v, 1)}</span> <span class="drobny">kg · ${ktory}, ${zPomiarow(ost.ile)}</span></p>
      ${zmiana ? `<p class="drobny" id="waga-zmiana">${bezSierot(zmiana)}</p>
      <div class="wykres wykres-cel">${wykresPomiarow(tyg, 1, `Średnia waga w tygodniach od poniedziałku: ${tyg.map(t => `${ddmm(new Date(t.ts))} ${fmt(t.v, 1)} kg`).join(', ')}`)}</div>` : ''}`;
  }
  const p = aktywnaWaga().pop();
  const pomiar = p ? `<p class="drobny" id="waga-ostatnia">Ostatni pomiar: ${nazwaDnia(poczatekDnia(new Date(p.ts)).getTime()).toLowerCase()}, ${kgTxt(p.kg)} · <button type="button" class="link link-wiersz" data-usun-wage="${esc(p.id)}">Usuń</button></p>` : '';
  return `<section id="waga"><h2 class="sekcja">Waga rano · średnia tygodnia</h2>
    <div class="karta">${wynik}
      <form id="formularz-wagi" novalidate>
        <div class="popraw-wiersz">
          <label class="pole-kcal"><span class="tylko-czytnik">Waga w kg</span><input type="text" inputmode="decimal" autocomplete="off" name="kg" value="${esc(stan.szkicWagi)}" aria-describedby="blad-kg podpowiedz-wagi"></label>
          <span class="drobny">kg</span>
          <button type="submit" class="przycisk-maly glowny">Zapisz wagę</button>
        </div>
        <span class="pole-blad" id="blad-kg"></span>
      </form>
      ${pomiar}
      <p class="drobny" id="podpowiedz-wagi">${bezSierot('Na czczo, przed ubraniem. Wystarczą 2-3 pomiary w tygodniu.')}</p>
    </div></section>`;
}

function sumyDni() {
  const m = new Map();
  for (const p of aktywneJedzenie()) {
    if (!maWartosc(p.kcal)) continue;
    const d = poczatekDnia(new Date(p.ts)).getTime();
    m.set(d, (m.get(d) || 0) + Number(p.kcal));
  }
  return m;
}
// "Wczoraj razem: 1800 kcal" dla dnia, w którym stoi posiłek.
function razemDnia(p) { const t = poczatekDnia(new Date(p.ts)).getTime(); return `${dzienKrotko(t)} razem: ${fmt(sumyDni().get(t) || 0)} kcal`; }

// Średnia z dni z wpisami w oknie 7 dni kończącym się w dniu `koniec`.
function sredniaOkna(sumy, koniec) {
  let s = 0, n = 0;
  for (let i = 0; i < 7; i++) {
    const v = sumy.get(dodajDni(koniec, -i).getTime());
    if (v != null) { s += v; n++; }
  }
  return n ? { srednia: Math.round(s / n), dni: n } : null;
}

function wykresSredniej(sumy) {
  const wczoraj = dodajDni(poczatekDnia(new Date()), -1);
  const DNI = 28;
  const pkt = [];
  for (let d = 0; d < DNI; d++) { const s = sredniaOkna(sumy, dodajDni(wczoraj, d - DNI + 1)); pkt.push(s ? s.srednia : null); }
  const znane = pkt.filter(v => v != null);
  if (znane.length < 2) return '';
  const W = 340, H = 112, L = 40, R = 54, T = 10, B = 20; // prawy margines na etykietę celu obok kropki
  const cel = K.cel_kcal_dzien;
  const ymax = Math.ceil(Math.max(cel, ...znane) * 1.15 / 500) * 500;
  const x = d => L + (W - L - R) * d / (DNI - 1);
  const y = v => T + (H - T - B) * (1 - v / ymax);
  let linie = '';
  const krok = ymax > 3500 ? 2000 : 1000;
  for (let v = krok; v < ymax; v += krok) linie += `<text x="${L - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${fmt(v)}</text>`;
  let sciezka = '', poprzedni = false;
  pkt.forEach((v, d) => { if (v == null) { poprzedni = false; return; } sciezka += (poprzedni ? 'L' : 'M') + x(d).toFixed(1) + ' ' + y(v).toFixed(1) + ' '; poprzedni = true; });
  const ost = pkt.length - 1 - pkt.slice().reverse().findIndex(v => v != null);
  const yc = y(cel).toFixed(1);
  const start = dodajDni(wczoraj, -DNI + 1);
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Średnia z 7 dni od ${ddmm(start)} do wczoraj, ostatnio ${fmt(pkt[ost])} kcal, cel ${fmt(cel)} kcal">
    <g aria-hidden="true">
      <line class="os" x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}"/>
      <text x="${L - 6}" y="${y(0) + 4}" text-anchor="end">0</text>
      ${linie}
      <line class="linia-puli" x1="${L}" x2="${W - R}" y1="${yc}" y2="${yc}"/>
      <text x="${W - R + 10}" y="${Number(yc) - 2}">cel</text>
      <text x="${W - R + 10}" y="${Number(yc) + 11}">${fmt(cel)}</text>
      <path class="linia-wykresu" d="${sciezka.trim()}"/>
      <circle class="punkt-dzis" cx="${x(ost).toFixed(1)}" cy="${y(pkt[ost]).toFixed(1)}" r="4"/>
      <text x="${L}" y="${H - 4}">${ddmm(start)}</text>
      <text x="${W - R}" y="${H - 4}" text-anchor="end">wczoraj</text>
    </g>
  </svg>`;
}

function kartaSredniejHtml() {
  const sumy = sumyDni();
  const sr = sredniaOkna(sumy, dodajDni(poczatekDnia(new Date()), -1));
  const cel = K.cel_kcal_dzien;
  let tresc;
  if (!sr) tresc = `<p class="drobny">${bezSierot('Średnia liczy się z pełnych dni, więc pierwsza pojawi się dzień po pierwszym wpisie.')}</p>`;
  else {
    const r = sr.srednia - cel;
    const roznica = Math.abs(r) < 10 ? 'równo z celem' : `${fmt(Math.abs(r))} kcal ${r > 0 ? 'powyżej' : 'poniżej'} celu`;
    const zIlu = sr.dni === 7 ? 'z 7 dni' : `z ${sr.dni} ${odmiana(sr.dni, ['dnia', 'dni', 'dni'])} z wpisami`;
    const wykres = wykresSredniej(sumy);
    tresc = `<p class="wiersz-liczby"><span class="liczba-duza" id="srednia-7">${fmt(sr.srednia)}</span> <span class="drobny">kcal dziennie</span></p>
    <p class="drobny" id="srednia-opis">${roznica} · ${zIlu}, bez dzisiaj</p>
    ${wykres ? `<div class="wykres wykres-cel">${wykres}</div>` : ''}`;
  }
  return `<section class="karta" id="karta-srednia" aria-labelledby="naglowek-srednia">
    <div class="pasek-naglowek"><h2 class="naglowek-karty" id="naglowek-srednia">Średnia z 7 dni</h2><span class="drobny">cel ${fmt(cel)} kcal</span></div>
    ${tresc}
  </section>`;
}

// Ostatnie różne posiłki do zapisania jednym dotknięciem, bez ponownego szacowania.
function ostatniePosilki() {
  const widziane = new Set(), wynik = [];
  for (const p of aktywneJedzenie().slice().sort((a, b) => new Date(b.ts) - new Date(a.ts))) {
    const k = p.opis.trim().toLowerCase();
    if (!maWartosc(p.kcal) || widziane.has(k)) continue;
    widziane.add(k);
    wynik.push(p);
    if (wynik.length === 6) break;
  }
  return wynik;
}

function ostatnieHtml() {
  const lista = ostatniePosilki();
  return `<div id="ostatnie-posilki">${lista.length ? `<h2 class="sekcja">Jeszcze raz, jednym dotknięciem</h2><div class="szybkie">${lista.map(p => `
    <button type="button" class="szybki" data-powtorz="${esc(p.id)}" aria-label="Zapisz jeszcze raz: ${esc(p.opis)}, ${fmt(p.kcal)} kcal">
      <span class="szybki-opis">${bezSierot(esc(p.opis))}</span><span class="szybki-kcal">${p.zrodlo === 'ai' ? 'ok. ' : ''}${fmt(p.kcal)} kcal</span>
    </button>`).join('')}</div>` : ''}</div>`;
}

/* ---------- Wskazówki AI z dziennika, na żądanie ----------
   Ostatnia odpowiedź leży w pamięci telefonu do następnej prośby. Model widzi opisy, godziny i kcal, nie zdjęcia. */

function wskazowkiHtml() {
  const w = czytajLS(magazyn.ns + 'wskazowki', null);
  const liczy = stan.wskazowkiLiczy;
  const lista = (tytul, punkty) => punkty && punkty.length ? `<h3 class="wsk-tytul">${tytul}</h3><ul class="wsk-lista">${punkty.map(x => `<li>${bezSierot(esc(x))}</li>`).join('')}</ul>` : '';
  const tresc = w
    ? `${lista('Co było dobre', w.dobre)}${lista('Czego mniej', w.mniej)}${w.na_tydzien ? `<h3 class="wsk-tytul">Na najbliższy tydzień</h3><p class="wsk-tekst">${bezSierot(esc(w.na_tydzien))}</p>` : ''}
      <p class="drobny">${bezSierot(`Z ${w.posilkow} ${odmiana(w.posilkow, ['posiłku', 'posiłków', 'posiłków'])}${w.srednia ? `, średnia ${fmt(w.srednia)} kcal z pełnych dni` : ''}${w.dni_pelnych ? `, wpisy są z ${w.dni_z_wpisami} z ${w.dni_pelnych} ${odmiana(w.dni_pelnych, ['pełnego dnia', 'pełnych dni', 'pełnych dni'])}` : ''}. Model widział opisy i kcal, nie zdjęcia.`)}</p>`
    : `<p class="drobny">${bezSierot('Model przeczyta posiłki z wybranego okresu i powie, co było dobre, czego jeść mniej i co zmienić w najbliższym tygodniu. Widzi opisy, godziny i kcal, nie zdjęcia.')}</p>`;
  const przyciski = [7, 30].map(d => `<button type="button" class="przycisk-maly" data-wskazowki="${d}"${liczy ? ' disabled' : ''}>${liczy === d ? 'Model czyta…' : `Z ${d} dni`}</button>`).join('');
  const naglowek = `Wskazówki AI${w ? ` · ${w.dni} dni, ${ddmm(new Date(w.ts))}` : ''}`;
  return `<details class="dzien-zwiniety wskazowki" id="wskazowki"${stan.wskazowkiOtwarte || liczy ? ' open' : ''}><summary><h2 class="sekcja">${naglowek}</h2></summary>
    <div class="karta">${tresc}<div class="wsk-przyciski" aria-live="polite">${przyciski}</div></div></details>`;
}

function odswiezWskazowki() {
  const el = document.getElementById('wskazowki');
  if (el && stan.ekran === 'jedzenie') el.outerHTML = wskazowkiHtml();
}

async function prosOWskazowki(dni) {
  if (stan.wskazowkiLiczy) return;
  stan.wskazowkiLiczy = dni;
  stan.wskazowkiOtwarte = true;
  odswiezWskazowki();
  try {
    zapiszLS(magazyn.ns + 'wskazowki', await magazyn.wskazowki(dni));
  } catch (e) {
    pokazToast({ tytul: 'Nie udało się pobrać wskazówek', opis: String(e.message || e) });
  } finally {
    stan.wskazowkiLiczy = null;
    odswiezWskazowki();
  }
}

function kcalPosilku(p) {
  if (p.zrodlo === 'czeka') return magazyn.status === 'offline' ? 'kcal po połączeniu' : 'liczę kcal…';
  if (!maWartosc(p.kcal)) return 'bez kcal';
  return (p.zrodlo === 'ai' ? 'ok. ' : '') + fmt(p.kcal) + ' kcal';
}

// Kcal tego posiłku są od modelu (albo model nie dał rady), a nie wpisane ręcznie.
const liczyModel = p => p.zrodlo === 'ai' || p.zrodlo === 'blad';

function wierszPosilku(p, razem) {
  if (stan.edycjaPosilku === p.id) {
    return `<form class="wpis popraw" data-popraw-posilek="${esc(p.id)}" novalidate>
      <p class="drobny">${czasWpisu(p.ts)} · ${kcalPosilku(p)}</p>
      <label class="pole-nazwa"><span class="tylko-czytnik">Nazwa posiłku</span><input type="text" name="opis" autocomplete="off" enterkeyhint="done" maxlength="200" value="${esc(p.opis)}" aria-describedby="blad-popraw${liczyModel(p) ? ' podpowiedz-popraw' : ''}"></label>
      ${liczyModel(p) ? `<p class="drobny" id="podpowiedz-popraw">${bezSierot('Po zmianie nazwy model policzy kcal od nowa.')}</p>` : ''}
      <div class="popraw-wiersz">
        <label class="pole-kcal"><span class="tylko-czytnik">Kcal: ${esc(p.opis)}</span><input type="text" inputmode="numeric" autocomplete="off" name="kcal" value="${maWartosc(p.kcal) ? esc(p.kcal) : ''}" aria-describedby="blad-popraw"></label>
        <span class="drobny">kcal</span>
        <button type="submit" class="przycisk-maly glowny">Zapisz</button>
      </div>
      <span class="pole-blad" id="blad-popraw"></span>
      <div class="popraw-wiersz">
        ${liczyModel(p) ? '<button type="button" class="przycisk-maly" data-przelicz>Policz ponownie</button>' : ''}
        <button type="button" class="przycisk-maly" data-usun-posilek>Usuń</button>
        <button type="button" class="przycisk-maly" data-anuluj-edycje>Anuluj</button>
      </div>
    </form>`;
  }
  const dopisek = p.zalozenia && liczyModel(p) ? `<span class="drobny zalozenia">${bezSierot(esc(p.zalozenia))}</span>` : '';
  // Kolumny jak w książeczce: kcal posiłku, potem "razem", czyli suma dnia narastająco do tego posiłku.
  const kwota = maWartosc(p.kcal) ? `${p.zrodlo === 'ai' ? '<small>ok.</small> ' : ''}${fmt(p.kcal)}` : `<small>${kcalPosilku(p)}</small>`;
  return `<div class="wpis wpis-posilek">
    <span class="wpis-czas">${czasWpisu(p.ts)}</span>
    <div class="wpis-opis"><strong>${bezSierot(esc(p.opis))}</strong>${dopisek}<button type="button" class="link link-wiersz" data-zmien-posilek="${esc(p.id)}" aria-label="Zmień: ${esc(p.opis)}">Zmień</button></div>
    <span class="wpis-kwota">${kwota}</span>
    <span class="wpis-saldo" aria-label="razem">${razem ? fmt(razem) : ''}</span>
  </div>`;
}

// Dziennik z ostatnich 7 dni. Suma dnia stoi bez porównania z celem: cel dotyczy średniej.
// Dziś rozwinięte; poprzednie dni to jedna linia z sumą, rozwijana dotknięciem (np. do poprawki).
// Pod spodem "Wcześniej": starsze dni w blokach po 7, każdy blok z taką średnią, jaką liczy karta na górze.
function dziennikHtml() {
  const dzis = poczatekDnia(new Date());
  const od = dodajDni(dzis, -6);
  const posilki = aktywneJedzenie().sort((a, b) => new Date(b.ts) - new Date(a.ts));
  // Wszystkie dni okna, także bez wpisów: zapomniany cały dzień też musi dać się uzupełnić.
  const grupy = new Map([0, 1, 2, 3, 4, 5, 6].map(n => [dodajDni(dzis, -n).getTime(), []]));
  const starsze = new Map();
  posilki.forEach(p => {
    const d = poczatekDnia(new Date(p.ts)).getTime();
    const cel = d >= od.getTime() ? grupy : starsze;
    if (!cel.has(d)) cel.set(d, []);
    cel.get(d).push(p);
  });
  const sumy = sumyDni();
  let html = '';
  for (const [t, lista] of grupy) html += dzienHtml(t, lista, sumy, t !== dzis.getTime());
  return `<div id="dziennik">${html}${wczesniejHtml(starsze, sumy, od)}</div>`;
}

function dzienHtml(t, lista, sumy, zwiniety, dopisz = true) {
  const dzis = poczatekDnia(new Date());
  const suma = sumy.get(t) || 0;
  const naglowek = `<h2 class="sekcja">${nazwaDnia(t)}${suma ? ` · ${fmt(suma)}&nbsp;kcal` : ''}</h2>`;
  // Lista idzie od najnowszego, a suma narastająca liczy się od najstarszego posiłku dnia.
  const razem = [];
  let n = 0;
  for (let i = lista.length - 1; i >= 0; i--) { if (maWartosc(lista[i].kcal)) n += Number(lista[i].kcal); razem[i] = maWartosc(lista[i].kcal) ? n : null; }
  const glowka = lista.length ? '<div class="glowka" aria-hidden="true"><span>Godz.</span><span>Posiłek</span><span>kcal</span><span>razem</span></div>' : '';
  const sd = skladListy(lista);
  const stopka = sd ? `<p class="drobny sklad-dnia">${SKLAD_ZAPIS.filter(k => k !== 'alkohol_g' || sd[k] > 0).map(k => `${NAZWY_SKLADU[k]} ${fmt(sd[k])}&nbsp;g`).join(' · ')}</p>` : '';
  const karta = `<div class="karta">${glowka}${lista.length ? lista.map((p, i) => wierszPosilku(p, razem[i])).join('') : `<p class="drobny">${t === dzis.getTime() ? 'Na razie pusto.' : 'Brak wpisów z tego dnia.'}</p>`}${stopka}</div>`;
  if (!zwiniety) return `<section class="dzien">${naglowek}${karta}</section>`;
  const otwarty = stan.rozwinieteDni.has(t) || lista.some(p => p.id === stan.edycjaPosilku);
  // Dopisać da się tylko do dni z listy "Dzień" w formularzu, czyli do ostatnich 7.
  const przycisk = dopisz ? `<button type="button" class="link link-dopisz" data-dopisz-dzien="${Math.round((dzis.getTime() - t) / 864e5)}">Dopisz posiłek do tego dnia</button>` : '';
  return `<details class="dzien dzien-zwiniety" data-dzien="${t}"${otwarty ? ' open' : ''}><summary>${naglowek}</summary>${przycisk ? karta.replace(/<\/div>$/, przycisk + '</div>') : karta}</details>`;
}

// Bloki po 7 dni wstecz od dnia przed oknem dziennika, aż do najstarszego posiłku. Średnia jak na karcie
// na górze: tylko z dni z wpisami. W środku same dni z wpisami.
function wczesniejHtml(starsze, sumy, od) {
  if (!starsze.size) return '';
  const najstarszy = Math.min(...starsze.keys());
  let html = '';
  for (let koniec = dodajDni(od, -1); koniec.getTime() >= najstarszy; koniec = dodajDni(koniec, -7)) {
    const poczatek = dodajDni(koniec, -6);
    const dni = [...starsze.keys()].filter(t => t >= poczatek.getTime() && t <= koniec.getTime()).sort((a, b) => b - a);
    const zakres = `${ddmm(poczatek)}-${ddmm(koniec)}`;
    if (!dni.length) { html += `<div class="tydzien tydzien-pusty"><h2 class="sekcja">${zakres} · brak wpisów</h2></div>`; continue; }
    const s = sredniaOkna(sumy, koniec);
    const ile = s && s.dni < 7 ? ` <span class="drobny">z ${s.dni} ${odmiana(s.dni, ['dnia', 'dni', 'dni'])}</span>` : '';
    const opis = s ? `śr. ${fmt(s.srednia)}&nbsp;kcal/dzień${ile}` : 'bez kcal';
    const t = koniec.getTime();
    const otwarty = stan.rozwinieteTygodnie.has(t) || dni.some(d => starsze.get(d).some(p => p.id === stan.edycjaPosilku));
    html += `<details class="tydzien dzien-zwiniety" data-tydzien="${t}"${otwarty ? ' open' : ''}><summary><h2 class="sekcja">${zakres} · ${opis}</h2></summary><div class="tydzien-dni">${dni.map(d => dzienHtml(d, starsze.get(d), sumy, true, false)).join('')}</div></details>`;
  }
  return `<h2 class="sekcja sekcja-wczesniej">Wcześniej</h2>${html}`;
}

// Dziś i 6 poprzednich dni: tyle obejmuje dziennik. Wartość = ile dni wstecz.
function opcjeDnia() {
  const dzis = poczatekDnia(new Date());
  const wybrany = String(stan.szkicPosilku.dzien || '0');
  return [0, 1, 2, 3, 4, 5, 6].map(n => `<option value="${n}"${String(n) === wybrany ? ' selected' : ''}>${nazwaDnia(dodajDni(dzis, -n).getTime())}</option>`).join('');
}

// "Dziś", "Wczoraj" albo sam dzień tygodnia wielką literą, do komunikatu po zapisie.
function dzienKrotko(t) {
  const n = nazwaDnia(t);
  return n.includes(',') ? n[0].toUpperCase() + n.slice(1, n.indexOf(',')) : n;
}

function ekranJedzenie() {
  // type="text" przy kcal z tego samego powodu co w teście: polska klawiatura iPhone'a.
  return `<div class="status" id="status"></div>
  ${okladka('Jedzenie')}
  ${kartaSredniejHtml()}
  <form id="formularz-posilku" class="karta formularz-posilku" novalidate>
    <div class="pola pola-posilek">
      <label class="pole"><span>Posiłek</span><input type="text" name="opis" autocomplete="off" enterkeyhint="done" maxlength="200" placeholder="np. schabowy, frytki" value="${esc(stan.szkicPosilku.opis || '')}" aria-describedby="blad-opis podpowiedz-posilku"><span class="pole-blad" id="blad-opis"></span></label>
      <label class="pole"><span>kcal</span><input type="text" inputmode="numeric" name="kcal" autocomplete="off" value="${esc(stan.szkicPosilku.kcal || '')}" aria-describedby="blad-kcal podpowiedz-posilku"><span class="pole-blad" id="blad-kcal"></span></label>
    </div>
    <div class="wiersz-dzien">
      <label class="pole-dzien"><span>Dzień</span><select name="dzien">${opcjeDnia()}</select></label>
      ${stan.zdjeciePosilku ? '' : '<label class="przycisk-maly przycisk-zdjecie">Zdjęcie<input type="file" accept="image/*" name="zdjecie" class="tylko-czytnik"></label>'}
    </div>
    ${stan.zdjeciePosilku ? `<div class="zdjecie-dodane"><img src="${stan.zdjeciePosilku.podglad}" alt="Zdjęcie posiłku" class="miniatura"><span class="drobny">${bezSierot('Model oceni porcję ze zdjęcia. Opis jest wtedy nieobowiązkowy.')}</span><button type="button" class="przycisk-maly" data-usun-zdjecie>Usuń</button></div>` : ''}
    <p class="drobny" id="podpowiedz-posilku">${bezSierot('Bez kcal policzy je model AI. Zdjęcie talerza albo gramy w opisie dadzą dokładniejszy wynik.')}</p>
    <button class="przycisk" type="submit">Zapisz posiłek</button>
  </form>
  ${ostatnieHtml()}
  ${wagaHtml()}
  ${skladHtml()}
  ${wskazowkiHtml()}
  ${dziennikHtml()}`;
}

// Gdy szacunek przychodzi w trakcie pisania, formularz zostaje nietknięty (fokus, kursor, wpisany tekst).
function odswiezJedzenie() {
  if (stan.ekran !== 'jedzenie') return;
  const wymien = (id, html) => {
    const el = document.getElementById(id);
    if (el) el.outerHTML = html;
  };
  wymien('karta-srednia', kartaSredniejHtml());
  wymien('ostatnie-posilki', ostatnieHtml());
  wymien('sklad', skladHtml());
  const dz = document.getElementById('dziennik');
  if (dz && !dz.contains(document.activeElement)) wymien('dziennik', dziennikHtml());
}

/* ---------- Renderowanie, animacja przyrostu ---------- */

const widok = document.getElementById('widok');

function renderuj(animuj = false) {
  const ekrany = { start: ekranStart, jedzenie: ekranJedzenie, drzewko: ekranDrzewko, test: ekranTest, historia: ekranHistoria };
  // Pole zdjęcia przechodzi przez przerysowanie to samo. Gdy aparat albo biblioteka są otwarte, a w tle
  // dojdą dane z arkusza, nowe pole nie dostałoby wybranego zdjęcia i trzeba by wybierać drugi raz.
  const poleZdjecia = widok.querySelector('input[name="zdjecie"]');
  widok.innerHTML = ekrany[stan.ekran]();
  const nowePole = widok.querySelector('input[name="zdjecie"]');
  if (poleZdjecia && nowePole) nowePole.replaceWith(poleZdjecia);
  document.querySelectorAll('.zakladki button').forEach(b => {
    const aktywna = b.dataset.ekran === stan.ekran;
    b.classList.toggle('aktywna', aktywna);
    if (aktywna) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  ozyw(animuj);
  odswiezStatus();
}

// Paski i liczby startują od ostatnio pokazanej wartości i dochodzą do nowej.
// Ekran rysuje się od nowa, więc bez tego przyrost byłby niewidoczny.
function ozyw(animuj) {
  const plynnie = animuj && !ruchOgraniczony();
  widok.querySelectorAll('[data-anim]').forEach(el => {
    const k = el.dataset.anim, cel = el.style.width, poprz = pamiec.szer[k];
    pamiec.szer[k] = cel;
    if (!plynnie || poprz == null || poprz === cel || parseFloat(poprz) > parseFloat(cel)) return;
    el.style.transition = 'none';
    el.style.width = poprz;
    void el.offsetWidth;
    el.style.transition = '';
    el.style.width = cel;
  });
  widok.querySelectorAll('[data-licz]').forEach(el => {
    const k = el.dataset.licz, cel = Number(el.dataset.wartosc), poprz = pamiec.licz[k];
    const sufiks = el.dataset.sufiks || '';
    pamiec.licz[k] = cel;
    if (!plynnie || poprz == null || poprz >= cel) return;
    const t0 = performance.now(), czas = 700;
    el.textContent = fmt(poprz) + sufiks;
    const krok = t => {
      const p = Math.min(1, (t - t0) / czas);
      const e = p === 1 ? 1 : 1 - Math.pow(2, -10 * p);
      el.textContent = fmt(Math.round(poprz + (cel - poprz) * e)) + sufiks;
      if (p < 1) requestAnimationFrame(krok);
    };
    requestAnimationFrame(krok);
  });
}

function swietuj(karty) {
  for (const id of [].concat(karty)) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.classList.remove('swieto');
    void el.offsetWidth;
    el.classList.add('swieto');
  }
}

let ostatniStatus = null;
function odswiezStatus() {
  // Wysyłka pada albo wraca już po narysowaniu ekranu: "liczę kcal…" musi wtedy przejść w "kcal po połączeniu" i z powrotem.
  if (magazyn.status !== ostatniStatus) {
    const bylo = ostatniStatus;
    ostatniStatus = magazyn.status;
    if (bylo !== null && magazyn.dane && magazyn.dane.jedzenie.some(p => p.zrodlo === 'czeka')) odswiezJedzenie();
  }
  const el = document.getElementById('status');
  if (!el) return;
  const n = magazyn.kolejka.length;
  if (magazyn.status === 'demo') el.textContent = 'Tryb demo: dane testowe tylko na tym telefonie';
  else if (magazyn.status === 'offline') el.textContent = n ? `Brak połączenia z arkuszem. Do wysłania: ${n}` : 'Brak połączenia z arkuszem';
  else if (n) el.textContent = `Wysyłanie: ${n}`;
  else el.textContent = '';
}

/* ---------- Komunikat na dole z akcjami ---------- */

const toast = { el: document.getElementById('toast'), timer: null, akcje: [], czas: 0, wstrzymany: false };

function pokazToast({ tytul, opis = '', akcje = [], swieto = false }) {
  toast.akcje = akcje;
  document.getElementById('toast-tytul').textContent = tytul;
  const o = document.getElementById('toast-opis');
  o.textContent = opis;
  o.hidden = !opis;
  document.getElementById('toast-akcje').innerHTML = akcje
    .map((a, i) => `<button type="button" data-akcja="${i}" class="${a.glowna ? 'glowna' : ''}${a.cicha ? 'cicha' : ''}">${esc(a.etykieta)}</button>`).join('');
  toast.el.classList.toggle('toast-swieto', swieto);
  toast.el.hidden = false;
  toast.czas = akcje.length ? 8000 : 3500;
  clearTimeout(toast.timer);
  // Palec, kursor albo fokus na komunikacie zatrzymują zegar (także gdy nowy komunikat zastąpił stary pod palcem).
  toast.wstrzymany = toast.el.matches(':hover') || toast.el.contains(document.activeElement);
  if (!toast.wstrzymany) toast.timer = setTimeout(schowajToast, toast.czas);
}
function schowajToast() { toast.el.hidden = true; toast.akcje = []; toast.wstrzymany = false; clearTimeout(toast.timer); }
function wstrzymajToast() { if (toast.el.hidden) return; toast.wstrzymany = true; clearTimeout(toast.timer); }
// Po zdjęciu palca zostaje połowa czasu, żeby komunikat nie znikał w pół czytania.
function wznowToast() {
  if (toast.el.hidden || !toast.wstrzymany) return;
  toast.wstrzymany = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(schowajToast, toast.czas / 2);
}
toast.el.addEventListener('pointerenter', wstrzymajToast);
toast.el.addEventListener('pointerleave', wznowToast);
toast.el.addEventListener('focusin', wstrzymajToast);
toast.el.addEventListener('focusout', e => { if (!toast.el.contains(e.relatedTarget)) wznowToast(); });

/* ---------- Akcje na wpisach ---------- */

function opisZmiany(przed, po, wpis) {
  const nazwa = NAZWA_TYPU(wpis.typ);
  const zysk = `${nazwa}: +${fmt(wpis.kcal_do_paska)} kcal`;
  const etap = po.zamkniete > przed.zamkniete;
  const cel = przed.tydzienKcal < K.cel_tydzien_kcal && po.tydzienKcal >= K.cel_tydzien_kcal;
  if (etap && cel) {
    return { tytul: `Etap ${po.zamkniete} zamknięty, cel tygodnia zrobiony`, opis: `Ekwiwalent ${fmtW(po.zamkniete * 0.5)} kg za tobą · tydzień: ${fmt(po.tydzienKcal)} / ${fmt(K.cel_tydzien_kcal)} kcal`, swieto: ['karta-cel', 'karta-tydzien'], etap };
  }
  if (etap) {
    return { tytul: `Etap ${po.zamkniete} zamknięty`, opis: `Ekwiwalent ${fmtW(po.zamkniete * 0.5)} kg za tobą. ${zysk}`, swieto: 'karta-cel', etap };
  }
  if (cel) {
    return { tytul: 'Cel tygodnia zrobiony', opis: `${fmt(po.tydzienKcal)} / ${fmt(K.cel_tydzien_kcal)} kcal. ${zysk}`, swieto: 'karta-tydzien' };
  }
  return { tytul: `${nazwa} · +${fmt(wpis.kcal_do_paska)} kcal`, opis: `Saldo ${fmt(po.pasek)} kcal · tydzień ${fmt(po.tydzienKcal)} / ${fmt(K.cel_tydzien_kcal)} · etap ${po.etapNr}: ${po.procentEtapu}%`, swieto: null };
}

// Po przeniesieniu pierwsza akcja odwraca tylko je. "Cofnij wpis" jest zawsze ostatni
// i cichy, żeby kciuk nie trafiał w niego po każdym zapisie.
function akcjeWpisu(wpis, odwrocenie) {
  const akcje = odwrocenie ? [odwrocenie] : [];
  if (!odwrocenie && poczatekDnia(new Date(wpis.ts)).getTime() === poczatekDnia(new Date()).getTime()) akcje.push({ etykieta: 'Wczoraj', wykonaj: () => przeniesNaWczoraj(wpis.id, -1) });
  akcje.push({ etykieta: 'Cofnij wpis', cicha: true, wykonaj: () => cofnij(wpis.id) });
  return akcje;
}

function zmienWpis(id, zmiany) {
  const przed = liczniki();
  magazyn.wykonaj({ action: 'update', id, zmiany });
  const po = liczniki();
  return { przed, po, wpis: magazyn.dane.wpisy.find(x => x.id === id) };
}

function zapiszRuch(typ) {
  const teraz = Date.now();
  if (stan.ostatniKlik && stan.ostatniKlik.typ === typ && teraz - stan.ostatniKlik.czas < 800) return;
  stan.ostatniKlik = { typ, czas: teraz };
  const przed = liczniki();
  const wpis = policzWpis(typ, { plus: typ === 'spacer' && stan.spacerPlus }, K);
  magazyn.wykonaj({ action: 'add', wpis });
  stan.spacerPlus = false;
  const po = liczniki();
  const zmiana = opisZmiany(przed, po, wpis);
  if (zmiana.etap) { pamiec.szer.etap = null; pamiec.licz.etap = null; pamiec.licz.procent = null; }
  stan.przekazanieEtapu = !!zmiana.etap;
  renderuj(true);
  stan.przekazanieEtapu = false;
  if (zmiana.swieto) swietuj(zmiana.swieto);
  pokazToast({ tytul: zmiana.tytul, opis: zmiana.opis, akcje: akcjeWpisu(wpis), swieto: !!zmiana.swieto });
}

// dni = -1 przenosi na wczoraj, +1 odwraca to przeniesienie.
function przeniesNaWczoraj(id, dni) {
  const w = magazyn.dane.wpisy.find(x => x.id === id);
  if (!w || w.cofniety) return;
  const { przed, po, wpis } = zmienWpis(id, { ts: dodajDni(new Date(w.ts), dni).toISOString() });
  renderuj();
  // W poniedziałek wczoraj to poprzedni tydzień: wynik tygodnia spada i trzeba powiedzieć dlaczego.
  const opis = po.tydzienKcal !== przed.tydzienKcal
    ? `${dni < 0 ? 'Wczoraj to poprzedni tydzień' : 'Wraca do tego tygodnia'}: ten tydzień ${fmt(po.tydzienKcal)} / ${fmt(K.cel_tydzien_kcal)} kcal.`
    : 'Kcal bez zmian, zmienia się tylko dzień.';
  pokazToast({
    tytul: dni < 0 ? `${NAZWA_TYPU(w.typ)} przeniesiony na wczoraj` : `${NAZWA_TYPU(w.typ)} z powrotem na dziś`, opis: bezSierot(opis),
    akcje: akcjeWpisu(wpis, dni < 0 ? { etykieta: 'Jednak dziś', wykonaj: () => przeniesNaWczoraj(id, 1) } : null)
  });
}

function cofnij(id) {
  const w = magazyn.dane.wpisy.find(x => x.id === id);
  if (!w || w.cofniety) return;
  stan.ostatniKlik = null;
  magazyn.wykonaj({ action: 'undo', id });
  renderuj();
  pokazToast({ tytul: `Cofnięto: ${NAZWA_TYPU(w.typ)}`, akcje: [{ etykieta: 'Przywróć', glowna: true, wykonaj: () => przywroc(id) }] });
}

function przywroc(id) {
  const w = magazyn.dane.wpisy.find(x => x.id === id);
  if (!w || !w.cofniety) return;
  magazyn.wykonaj({ action: 'restore', id });
  renderuj(true);
  pokazToast({ tytul: `Przywrócono: ${NAZWA_TYPU(w.typ)}` });
}

/* ---------- Zestaw domowy (panel od dołu) ---------- */

function otworzZestaw() {
  const z = zestawDomowy();
  const d = document.getElementById('zestaw');
  document.getElementById('zestaw-tresc').innerHTML = `
    <h2 id="zestaw-naglowek">Dzisiejszy zestaw: 3 rundy</h2>
    <ul class="lista-zestawu">
      <li><strong>${z.pompki}</strong> ${odmiana(z.pompki, ['pompka', 'pompki', 'pompek'])}</li>
      <li><strong>${z.przysiady}</strong> ${odmiana(z.przysiady, ['przysiad', 'przysiady', 'przysiadów'])}</li>
      <li>deska <strong>${z.deska} s</strong></li>
    </ul>
    <p class="drobny">Przerwa między rundami ok. 1 min. Liczby to ok. 60% wyniku z ostatniego testu.</p>
    <button type="button" class="przycisk" data-zapisz-zestaw>Zrobione, zapisz (+${fmt(policzWpis('dom', {}, K).kcal_do_paska)} kcal)</button>
    <button type="button" class="przycisk przycisk-drugi" data-zamknij-zestaw>Zamknij</button>`;
  if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
}
function zamknijZestaw() {
  const d = document.getElementById('zestaw');
  if (typeof d.close === 'function' && d.open) d.close(); else d.removeAttribute('open');
}

/* ---------- Test miesięczny ---------- */

function pokazKomunikatTestu(tekst, blad) {
  const el = document.getElementById('komunikat-testu');
  if (!el) return;
  el.textContent = tekst;
  el.hidden = false;
  el.classList.toggle('blad', !!blad);
}

// Błąd stoi pod polem, którego dotyczy (pod przyciskiem zasłoniłaby go klawiatura).
function oznaczPole(form, id, tekst) {
  const pole = form.elements[id];
  const el = document.getElementById('blad-' + id);
  if (!pole || !el) return;
  el.textContent = tekst;
  if (tekst) pole.setAttribute('aria-invalid', 'true'); else pole.removeAttribute('aria-invalid');
}

function zapiszTest(form) {
  const dane = new FormData(form);
  const test = { id: nowyId(), data: new Date().toISOString(), usuniety: false };
  const bledy = [];
  let cokolwiek = false;
  for (const p of POLA_TESTU) {
    oznaczPole(form, p.id, '');
    const surowe = String(dane.get(p.id) || '').replace(',', '.').trim();
    if (surowe === '') { test[p.id] = null; continue; }
    const v = Number(surowe);
    const s = K.sciezki.find(x => x.id === p.id);
    const min = p.min != null ? p.min : 0, max = p.max != null ? p.max : (s ? s.max : 1000);
    if (isNaN(v)) bledy.push({ id: p.id, tekst: 'To nie jest liczba.' });
    else if (v < min || v > max) bledy.push({ id: p.id, tekst: `Wpisz od ${fmt(min)} do ${fmt(max)}.` });
    test[p.id] = isNaN(v) ? null : v;
    cokolwiek = true;
  }
  // Błąd pokazujemy bez rysowania ekranu od nowa, żeby nie skasować wpisanych wartości.
  if (bledy.length) {
    for (const b of bledy) oznaczPole(form, b.id, b.tekst);
    pokazKomunikatTestu(bledy.length === 1 ? 'Popraw zaznaczone pole.' : `Popraw zaznaczone pola (${bledy.length}).`, true);
    form.elements[bledy[0].id].focus();
    return;
  }
  if (!cokolwiek) { pokazKomunikatTestu('Wpisz przynajmniej jeden wynik.', true); return; }
  const przed = K.sciezki.map(s => ({ s, v: najlepszy(s) }));
  magazyn.wykonaj({ action: 'test', test });
  const nowe = [];
  for (const { s, v } of przed) {
    const po = najlepszy(s);
    for (const p of s.progi) if (po.zTestu && po.v >= p && !(v.zTestu && v.v >= p)) nowe.push(`${s.nazwa} ${fmtW(p)}`);
  }
  stan.komunikatTestu = nowe.length ? `Zapisano. Nowe progi: ${nowe.join(', ')}.` : 'Zapisano. Tym razem bez nowego progu.';
  stan.szkicTestu = {};
  renderuj();
}

function usunTest(id) {
  const t = magazyn.dane.testy.find(x => x.id === id);
  if (!t) return;
  magazyn.wykonaj({ action: 'delete_test', id });
  stan.komunikatTestu = '';
  renderuj();
  pokazToast({ tytul: `Usunięto test z ${ddmm(new Date(t.data))}`, akcje: [{ etykieta: 'Przywróć', glowna: true, wykonaj: () => { magazyn.wykonaj({ action: 'restore_test', id }); renderuj(); pokazToast({ tytul: 'Test przywrócony' }); } }] });
}

/* ---------- Akcje na posiłkach ---------- */

const jestDzis = ts => poczatekDnia(new Date(ts)).getTime() === poczatekDnia(new Date()).getTime();
const znajdzPosilek = id => magazyn.dane.jedzenie.find(x => x.id === id);

function akcjePosilku(p, pierwsza) {
  const akcje = pierwsza ? [pierwsza] : [];
  if (jestDzis(p.ts)) akcje.push({ etykieta: 'Wczoraj', wykonaj: () => przeniesPosilek(p.id, -1) });
  akcje.push({ etykieta: 'Usuń wpis', cicha: true, wykonaj: () => usunPosilek(p.id) });
  return akcje;
}

function dodajPosilek(posilek, dodatki = {}) {
  magazyn.wykonaj(Object.assign({ action: 'food_add', posilek }, dodatki));
  renderuj();
  const p = znajdzPosilek(posilek.id);
  pokazToast(maWartosc(p.kcal)
    ? { tytul: `${skrot(p.opis)} · ${kcalPosilku(p)}`, opis: razemDnia(p), akcje: akcjePosilku(p) }
    : { tytul: `${skrot(p.opis)} · liczę kcal`, opis: magazyn.status === 'offline' ? 'Policzę po połączeniu z arkuszem.' : dodatki.zdjecie ? 'Model AI ocenia zdjęcie, to kilka sekund.' : 'Model AI szacuje, to kilka sekund.', akcje: akcjePosilku(p) });
}

function zapiszPosilek(form) {
  const opis = nazwaZPola(form);
  const surowe = String(form.elements.kcal.value).replace(',', '.').replace(/\s/g, '');
  oznaczPole(form, 'opis', '');
  oznaczPole(form, 'kcal', '');
  const bledy = [];
  let kcal = null;
  const zdjecie = stan.zdjeciePosilku;
  if (!opis && !zdjecie) bledy.push(['opis', 'Wpisz, co było na talerzu, albo dodaj zdjęcie.']);
  if (surowe !== '') {
    const v = Number(surowe);
    if (isNaN(v)) bledy.push(['kcal', 'To nie jest liczba.']);
    else if (v < 1 || v > 6000) bledy.push(['kcal', 'Od 1 do 6000.']);
    else kcal = Math.round(v);
  }
  if (bledy.length) {
    for (const [id, tekst] of bledy) oznaczPole(form, id, tekst);
    form.elements[bledy[0][0]].focus();
    return;
  }
  const dni = Math.min(6, Math.max(0, Number(form.elements.dzien.value) || 0));
  const ts = dodajDni(new Date(), -dni);
  if (dni) stan.rozwinieteDni.add(poczatekDnia(ts).getTime());
  stan.szkicPosilku = {};
  stan.zdjeciePosilku = null;
  // Zdjęcie idzie tylko wtedy, gdy model ma liczyć kcal; wpisane kcal mają pierwszeństwo.
  const zeZdjecia = zdjecie && kcal == null;
  dodajPosilek({ id: nowyId(), ts: ts.toISOString(), opis: (opis || 'Zdjęcie posiłku').slice(0, 200), kcal, zrodlo: kcal != null ? 'ja' : 'czeka', zalozenia: '', usuniety: false },
    zeZdjecia ? { zdjecie: zdjecie.dane, bezOpisu: !opis } : {});
}

// "Dopisz posiłek do tego dnia" w dzienniku: ustawia dzień w formularzu i przenosi do pola posiłku.
function dopiszDoDnia(dniWstecz) {
  stan.szkicPosilku.dzien = String(dniWstecz);
  renderuj();
  const pole = document.querySelector('#formularz-posilku [name="opis"]');
  if (pole) { pole.scrollIntoView({ block: 'center' }); pole.focus({ preventScroll: true }); }
}

// Zdjęcie z aparatu albo biblioteki, zmniejszone do 1024 px na dłuższym boku (ok. 0,1-0,2 MB w JPEG).
async function wczytajZdjecie(plik) {
  if (!plik) return;
  try {
    const url = URL.createObjectURL(plik);
    const img = new Image();
    img.src = url;
    await img.decode();
    const skala = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * skala);
    c.height = Math.round(img.naturalHeight * skala);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    const podglad = c.toDataURL('image/jpeg', 0.8);
    stan.zdjeciePosilku = { podglad, dane: podglad.slice(podglad.indexOf(',') + 1) };
    renderuj();
  } catch (e) {
    pokazToast({ tytul: 'Nie udało się wczytać zdjęcia', opis: 'Spróbuj jeszcze raz albo wpisz sam opis.' });
  }
}

function powtorzPosilek(id) {
  const z = znajdzPosilek(id);
  if (!z) return;
  // Po pierwszym dotknięciu przycisk wskazuje już nowy wpis, więc blokada idzie po nazwie, nie po id.
  const klucz = 'posilek:' + z.opis.trim().toLowerCase();
  const teraz = Date.now();
  if (stan.ostatniKlik && stan.ostatniKlik.typ === klucz && teraz - stan.ostatniKlik.czas < 800) return;
  stan.ostatniKlik = { typ: klucz, czas: teraz };
  // Skład idzie z oryginałem, więc arkusz nie pyta modelu drugi raz.
  const sklad = maWartosc(z.bialko_g) ? Object.fromEntries(SKLAD_ZAPIS.map(k => [k, z[k] ?? 0])) : {};
  dodajPosilek(Object.assign({ id: nowyId(), ts: new Date().toISOString(), opis: z.opis, kcal: z.kcal, zrodlo: z.zrodlo === 'ai' ? 'ai' : 'ja', zalozenia: z.zrodlo === 'ai' ? z.zalozenia : '', usuniety: false }, sklad));
}

// Wynik modelu: liczba z założeniami i od razu możliwość poprawki.
function poSzacunku(p) {
  odswiezJedzenie();
  if (p.usuniety) return;
  if (p.zrodlo === 'ai') {
    pokazToast({ tytul: `${skrot(p.opis)}: ok. ${fmt(p.kcal)} kcal`, opis: p.zalozenia, akcje: akcjePosilku(p, { etykieta: 'Popraw', wykonaj: () => edytujPosilek(p.id) }) });
  } else if (p.zrodlo === 'blad') {
    pokazToast({ tytul: `${skrot(p.opis)}: nie udało się policzyć`, opis: p.zalozenia,
      akcje: [{ etykieta: 'Policz ponownie', wykonaj: () => przeliczPosilek(p.id) }, { etykieta: 'Wpisz kcal', wykonaj: () => edytujPosilek(p.id) }] });
  }
}

function edytujPosilek(id) {
  stan.ekran = 'jedzenie';
  stan.edycjaPosilku = id;
  renderuj();
  const pole = document.querySelector('[data-popraw-posilek] [name="kcal"]');
  if (pole) { pole.focus(); pole.select(); pole.closest('form').scrollIntoView({ block: 'center' }); }
}

// Zmieniona nazwa bez zmiany kcal z modelu: model liczy ten sam wpis od nowa. Kcal wpisane ręcznie mają pierwszeństwo,
// a wyczyszczone przy nowej nazwie też oddają liczenie modelowi.
function zapiszPoprawke(form) {
  const id = form.dataset.poprawPosilek;
  const przed = znajdzPosilek(id);
  const opis = nazwaZPola(form);
  const nowaNazwa = opis !== jednaSpacja(przed.opis);
  const surowe = String(form.elements.kcal.value).replace(',', '.').replace(/\s/g, '');
  const v = Number(surowe);
  const bladKcal = surowe === '' ? (nowaNazwa ? '' : 'Wpisz kcal.') : isNaN(v) ? 'To nie jest liczba.' : (v < 1 || v > 6000) ? 'Od 1 do 6000.' : '';
  const blad = opis ? bladKcal : 'Wpisz nazwę posiłku.';
  if (blad) {
    const pole = form.elements[opis ? 'kcal' : 'opis'];
    document.getElementById('blad-popraw').textContent = blad;
    form.querySelectorAll('[aria-invalid]').forEach(x => x.removeAttribute('aria-invalid'));
    pole.setAttribute('aria-invalid', 'true');
    pole.focus();
    return;
  }
  const kcal = Math.round(v);
  const teSameKcal = surowe !== '' && maWartosc(przed.kcal) && kcal === Number(przed.kcal);
  if (nowaNazwa && (surowe === '' || (teSameKcal && liczyModel(przed)))) { przeliczPosilek(id, opis); return; }
  const zmiany = nowaNazwa && teSameKcal ? {} : { kcal, zrodlo: 'ja' };
  if (nowaNazwa) zmiany.opis = opis;
  magazyn.wykonaj({ action: 'food_update', id, zmiany });
  stan.edycjaPosilku = null;
  renderuj();
  const p = znajdzPosilek(id);
  pokazToast({ tytul: `${skrot(p.opis)} · ${fmt(p.kcal)} kcal`, opis: `Poprawione. ${razemDnia(p)}` });
}
const jednaSpacja = s => String(s).trim().replace(/\s+/g, ' ');
const nazwaZPola = form => jednaSpacja(form.elements.opis.value);

function przeliczPosilek(id, opis) {
  const p = znajdzPosilek(id);
  if (!p || p.usuniety) return;
  magazyn.wykonaj({ action: 'food_update', id, zmiany: Object.assign({ kcal: null }, opis && opis !== jednaSpacja(p.opis) ? { opis } : {}) });
  stan.edycjaPosilku = null;
  renderuj();
  pokazToast({ tytul: `${skrot(p.opis)} · liczę kcal`, opis: magazyn.status === 'offline' ? 'Policzę po połączeniu z arkuszem.' : 'Model AI szacuje, to kilka sekund.' });
}

function usunPosilek(id) {
  const p = znajdzPosilek(id);
  if (!p || p.usuniety) return;
  magazyn.wykonaj({ action: 'food_delete', id });
  stan.edycjaPosilku = null;
  renderuj();
  pokazToast({ tytul: `Usunięto: ${skrot(p.opis)}`, akcje: [{ etykieta: 'Przywróć', glowna: true, wykonaj: () => {
    magazyn.wykonaj({ action: 'food_restore', id });
    renderuj();
    pokazToast({ tytul: `Przywrócono: ${skrot(p.opis)}` });
  } }] });
}

// dni = -1 przenosi na wczoraj, +1 odwraca to przeniesienie.
function przeniesPosilek(id, dni) {
  const p = znajdzPosilek(id);
  if (!p || p.usuniety) return;
  magazyn.wykonaj({ action: 'food_update', id, zmiany: { ts: dodajDni(new Date(p.ts), dni).toISOString() } });
  renderuj();
  pokazToast({
    tytul: dni < 0 ? `${skrot(p.opis)} na wczoraj` : `${skrot(p.opis)} z powrotem na dziś`,
    opis: dni < 0 ? 'Wejdzie do średniej od razu, bo wczoraj to pełny dzień.' : '',
    akcje: dni < 0 ? [{ etykieta: 'Jednak dziś', wykonaj: () => przeniesPosilek(id, 1) }] : []
  });
}

/* ---------- Akcje na wadze ---------- */

function zapiszWage(form) {
  const surowe = String(form.elements.kg.value).replace(',', '.').replace(/\s/g, '');
  const v = Number(surowe);
  const [min, max] = WAGA_ZAKRES;
  const blad = surowe === '' ? 'Wpisz wagę.' : isNaN(v) ? 'To nie jest liczba.' : (v < min || v > max) ? `Od ${min} do ${max} kg.` : '';
  oznaczPole(form, 'kg', blad);
  if (blad) { form.elements.kg.focus(); return; }
  const pomiar = { id: nowyId(), ts: new Date().toISOString(), kg: Math.round(10 * v) / 10, usuniety: false };
  stan.szkicWagi = '';
  magazyn.wykonaj({ action: 'weight_add', pomiar });
  renderuj();
  const t = tygodnieWagi().pop();
  pokazToast({ tytul: `Waga ${kgTxt(pomiar.kg)}`, opis: `Średnia tygodnia: ${kgTxt(t.v)} ${zPomiarow(t.ile)}`, akcje: [{ etykieta: 'Usuń wpis', cicha: true, wykonaj: () => usunWage(pomiar.id) }] });
}

function usunWage(id) {
  const w = (magazyn.dane.waga || []).find(x => x.id === id);
  if (!w || w.usuniety) return;
  magazyn.wykonaj({ action: 'weight_delete', id });
  renderuj();
  pokazToast({ tytul: `Usunięto: waga ${kgTxt(w.kg)}`, akcje: [{ etykieta: 'Przywróć', glowna: true, wykonaj: () => {
    magazyn.wykonaj({ action: 'weight_restore', id });
    renderuj();
    pokazToast({ tytul: `Przywrócono: waga ${kgTxt(w.kg)}` });
  } }] });
}

/* ---------- Przechodzenie między ekranami: zakładki i przesunięcie palcem ---------- */

const KOLEJNOSC_EKRANOW = ['start', 'jedzenie', 'drzewko', 'test', 'historia'];

// kierunek: 1 = następny ekran wjeżdża z prawej, -1 = poprzedni z lewej, 0 = bez animacji (dotknięcie zakładki).
function przejdzNa(ekran, kierunek = 0) {
  stan.ekran = ekran;
  stan.komunikatTestu = '';
  stan.edycjaPosilku = null;
  renderuj();
  window.scrollTo(0, 0);
  widok.classList.remove('wjazd-z-prawej', 'wjazd-z-lewej');
  if (kierunek && !ruchOgraniczony()) {
    void widok.offsetWidth;
    widok.classList.add(kierunek > 0 ? 'wjazd-z-prawej' : 'wjazd-z-lewej');
  }
}

// Przesunięcie musi być wyraźnie poziome i krótkie, żeby przewijanie w pionie nie zmieniało ekranu.
// W polach tekstowych palec przesuwa kursor, a w otwartym panelu i komunikacie gest należy do nich.
let dotyk = null;
document.addEventListener('touchstart', e => {
  dotyk = null;
  if (e.touches.length !== 1 || document.querySelector('dialog[open]')) return;
  if (e.target.closest('input, textarea, select, #toast, [data-popraw-posilek]')) return;
  dotyk = { x: e.touches[0].clientX, y: e.touches[0].clientY, czas: Date.now() };
}, { passive: true });
document.addEventListener('touchcancel', () => { dotyk = null; }, { passive: true });
document.addEventListener('touchend', e => {
  if (!dotyk) return;
  const t = e.changedTouches[0];
  const dx = t.clientX - dotyk.x, dy = t.clientY - dotyk.y, czas = Date.now() - dotyk.czas;
  dotyk = null;
  if (Math.abs(dx) < 60 || Math.abs(dx) < 2 * Math.abs(dy) || czas > 800) return;
  const k = dx < 0 ? 1 : -1;
  const cel = KOLEJNOSC_EKRANOW[KOLEJNOSC_EKRANOW.indexOf(stan.ekran) + k];
  if (!cel) return;
  schowajToast();
  przejdzNa(cel, k);
}, { passive: true });

/* ---------- Zdarzenia ---------- */

document.addEventListener('click', e => {
  const akcja = e.target.closest('[data-akcja]');
  if (akcja) { const a = toast.akcje[Number(akcja.dataset.akcja)]; if (a) a.wykonaj(); return; }
  // Kafelki zapisu same pokazują nowy komunikat; drugie dotknięcie (zablokowane jako dubel) nie może go chować.
  if (!e.target.closest('#toast') && !toast.el.hidden && !e.target.closest('.kafelek-zapis, .szybki')) schowajToast();

  const zak = e.target.closest('.zakladki button, [data-przejdz]');
  if (zak) { przejdzNa(zak.dataset.ekran || zak.dataset.przejdz); return; }
  const kaf = e.target.closest('.kafelek-zapis');
  if (kaf) { zapiszRuch(kaf.dataset.typ); return; }
  const opc = e.target.closest('.kafelek-opcja');
  if (opc) {
    stan.ostatniKlik = null;
    if (opc.dataset.opcja === 'zestaw') { otworzZestaw(); return; }
    if (opc.dataset.opcja === 'plus') {
      stan.spacerPlus = !stan.spacerPlus;
      renderuj();
      const nowy = document.querySelector('[data-opcja="plus"]');
      if (nowy) nowy.focus();
    }
    return;
  }
  if (e.target.closest('[data-zapisz-zestaw]')) { zamknijZestaw(); zapiszRuch('dom'); return; }
  if (e.target.closest('[data-zamknij-zestaw]') || e.target.id === 'zestaw') { zamknijZestaw(); return; }
  const cof = e.target.closest('[data-cofnij]');
  if (cof) { cofnij(cof.dataset.cofnij); return; }
  const prz = e.target.closest('[data-przywroc]');
  if (prz) { przywroc(prz.dataset.przywroc); return; }
  const ut = e.target.closest('[data-usun-test]');
  if (ut) { usunTest(ut.dataset.usunTest); return; }
  const wsk = e.target.closest('[data-wskazowki]');
  if (wsk) { prosOWskazowki(Number(wsk.dataset.wskazowki)); return; }
  if (e.target.closest('[data-usun-zdjecie]')) { stan.zdjeciePosilku = null; renderuj(); return; }
  const dop = e.target.closest('[data-dopisz-dzien]');
  if (dop) { dopiszDoDnia(dop.dataset.dopiszDzien); return; }
  const pow = e.target.closest('[data-powtorz]');
  if (pow) { powtorzPosilek(pow.dataset.powtorz); return; }
  const uw = e.target.closest('[data-usun-wage]');
  if (uw) { usunWage(uw.dataset.usunWage); return; }
  const zm = e.target.closest('[data-zmien-posilek]');
  if (zm) { edytujPosilek(zm.dataset.zmienPosilek); return; }
  const edycja = e.target.closest('[data-popraw-posilek]');
  if (edycja) {
    const id = edycja.dataset.poprawPosilek;
    if (e.target.closest('[data-przelicz]')) przeliczPosilek(id, nazwaZPola(edycja));
    else if (e.target.closest('[data-usun-posilek]')) usunPosilek(id);
    else if (e.target.closest('[data-anuluj-edycje]')) { stan.edycjaPosilku = null; renderuj(); }
  }
});
document.addEventListener('change', e => {
  if (e.target.matches('#formularz-posilku input[name="zdjecie"]')) {
    const plik = e.target.files[0];
    e.target.value = ''; // pole bywa to samo przy kolejnej próbie, a to samo zdjęcie wybrane drugi raz musi znów zadziałać
    wczytajZdjecie(plik);
  }
});
// toggle nie wędruje w górę drzewa, stąd nasłuch w fazie przechwytywania.
document.addEventListener('toggle', e => {
  const d = e.target;
  if (!d.matches) return;
  if (d.id === 'wskazowki') { stan.wskazowkiOtwarte = d.open; return; }
  if (d.matches('details[data-tydzien]')) { stan.rozwinieteTygodnie[d.open ? 'add' : 'delete'](Number(d.dataset.tydzien)); return; }
  if (!d.matches('details[data-dzien]')) return;
  if (d.open) stan.rozwinieteDni.add(Number(d.dataset.dzien));
  else stan.rozwinieteDni.delete(Number(d.dataset.dzien));
}, true);
document.addEventListener('input', e => {
  const posilek = e.target.closest('#formularz-posilku input, #formularz-posilku select');
  if (posilek) {
    stan.szkicPosilku[posilek.name] = posilek.value;
    if (posilek.hasAttribute('aria-invalid')) oznaczPole(posilek.form, posilek.name, '');
    return;
  }
  if (e.target.matches('#formularz-wagi input')) {
    stan.szkicWagi = e.target.value;
    if (e.target.hasAttribute('aria-invalid')) oznaczPole(e.target.form, 'kg', '');
    return;
  }
  const pole = e.target.closest('#formularz-testu input');
  if (!pole) return;
  stan.szkicTestu[pole.name] = pole.value;
  if (pole.hasAttribute('aria-invalid')) oznaczPole(pole.form, pole.name, '');
});
document.addEventListener('submit', e => {
  if (e.target.id === 'formularz-testu') { e.preventDefault(); zapiszTest(e.target); }
  if (e.target.id === 'formularz-posilku') { e.preventDefault(); zapiszPosilek(e.target); }
  if (e.target.id === 'formularz-wagi') { e.preventDefault(); zapiszWage(e.target); }
  if (e.target.matches('[data-popraw-posilek]')) { e.preventDefault(); zapiszPoprawke(e.target); }
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || magazyn.demo) return;
  magazyn.wczytaj().then(() => {
    K = zbudujKonfig(magazyn.dane.ustawienia, magazyn.dane.progi);
    if (stan.ekran !== 'test') renderuj(); else odswiezStatus();
  });
});
window.addEventListener('online', () => magazyn.wyslij());

async function start() {
  if (magazyn.dane) { K = zbudujKonfig(magazyn.dane.ustawienia, magazyn.dane.progi); renderuj(); }
  if (zmianaKonta === 'kolejka') pokazToast({ tytul: 'Link nie zmienił konta', opis: 'Ten telefon ma jeszcze niewysłane wpisy poprzedniego konta. Otwórz link ponownie, gdy się wyślą.' });
  await magazyn.wczytaj();
  K = zbudujKonfig(magazyn.dane.ustawienia, magazyn.dane.progi);
  renderuj();
}
start();
