// ---------- Pomocné funkce ----------

// Odstraní diakritiku a velká písmena, aby šlo hledat "honda" i "Hóndá"
function normalizuj(text) {
  return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

// Převede "17,5" na číslo 17.5
function naCislo(text) {
  return parseFloat(String(text).replace(",", ".").trim());
}

// Formát čísla s desetinnou čárkou, zaokrouhleno na 0,1
function cs(cislo) {
  return String(Math.round(cislo * 10) / 10).replace(".", ",");
}

function id(nazev) { return document.getElementById(nazev); }

// ---------- Ukládání do telefonu (localStorage) ----------
function uloz(klic, hodnota) {
  try { localStorage.setItem(klic, JSON.stringify(hodnota)); } catch (e) {}
}

function nacti(klic) {
  try {
    var data = localStorage.getItem(klic);
    return data ? JSON.parse(data) : null;
  } catch (e) { return null; }
}

function smaz(klic) {
  try { localStorage.removeItem(klic); } catch (e) {}
}

// ---------- Stav aplikace ----------
var vybrana = null;   // vybraná motorka
var stav = null;      // stav nádrže: { litry, ujetoKm, doPlna, cas }

function klicMotorky(m) {
  return m ? (m.vyrobce + "|" + m.model + "|" + m.rok) : "";
}

// =====================================================
// MODUL 1: výběr motorky
// =====================================================

function zobrazKartu() {
  var karta = id("karta");
  if (!vybrana) { karta.className = "karta skryte"; return; }

  var pouzitelne = vybrana.nadrz_l - vybrana.rezerva_l;
  var dojezdBezRezervy = pouzitelne / vybrana.spotreba_l100km * 100;
  var dojezdCelkem = vybrana.nadrz_l / vybrana.spotreba_l100km * 100;

  var nazev = vybrana.vyrobce ? vybrana.vyrobce + " " + vybrana.model : vybrana.model;
  if (vybrana.rok) { nazev += " (" + vybrana.rok + ")"; }

  var poznamka = vybrana.kalibrovano ? " (změřeno)" : "";

  karta.className = "karta";
  karta.innerHTML =
    "<b>Vybráno: " + nazev + "</b><br>" +
    "Nádrž: " + cs(vybrana.nadrz_l) + " l<br>" +
    "Rezerva: " + cs(vybrana.rezerva_l) + " l<br>" +
    "Spotřeba: " + cs(vybrana.spotreba_l100km) + " l/100 km" + poznamka + "<br>" +
    "Dojezd z plné nádrže do rezervy: <b>" + Math.round(dojezdBezRezervy) + " km</b><br>" +
    "Dojezd celkem včetně rezervy: <b>" + Math.round(dojezdCelkem) + " km</b>";

  // Fotka motorky (pokud je zadaná a soubor existuje, jinak se nezobrazí)
  if (vybrana.foto) {
    var obrazek = document.createElement("img");
    obrazek.className = "foto";
    obrazek.src = vybrana.foto;
    obrazek.alt = nazev;
    obrazek.onerror = function () { obrazek.remove(); };
    karta.insertBefore(obrazek, karta.firstChild);
  }
}

function vyber(motorka) {
  // Při změně motorky se stav nádrže vynuluje (patří k jiné motorce)
  if (klicMotorky(motorka) !== klicMotorky(vybrana)) {
    zastavSledovani(false);
    stav = null;
    smaz("stavNadrze");
    id("kalibrace").className = "karta skryte";
    id("tUjeto").value = "";
  }
  vybrana = motorka;
  uloz("vybranaMotorka", vybrana);
  zobrazKartu();
  zobrazTankovani();
  id("karta").scrollIntoView({ behavior: "smooth" });
}

function vykresliSeznam() {
  var dotaz = normalizuj(id("hledat").value);
  var seznam = id("seznam");
  seznam.innerHTML = "";

  var nalezeno = 0;
  MOTORKY.forEach(function (m) {
    var text = normalizuj(m.vyrobce + " " + m.model + " " + m.rok);
    if (text.indexOf(dotaz) === -1) { return; }
    nalezeno++;

    var li = document.createElement("li");
    li.textContent = m.vyrobce + " " + m.model + " (" + m.rok + ")";
    li.addEventListener("click", function () { vyber(m); });
    seznam.appendChild(li);
  });

  if (nalezeno === 0) {
    var prazdne = document.createElement("li");
    prazdne.textContent = "Nic nenalezeno. Použij tlačítko „Moje motorka není v seznamu“.";
    seznam.appendChild(prazdne);
  }
}

id("hledat").addEventListener("input", vykresliSeznam);

id("tlacitkoVlastni").addEventListener("click", function () {
  id("formular").classList.toggle("skryte");
});

id("tlacitkoPouzit").addEventListener("click", function () {
  var nadrz = naCislo(id("vNadrz").value);
  var rezerva = naCislo(id("vRezerva").value);
  var spotreba = naCislo(id("vSpotreba").value);
  var nazev = id("vNazev").value.trim() || "Moje motorka";
  var chyba = id("chyba");

  if (isNaN(nadrz) || isNaN(rezerva) || isNaN(spotreba)) {
    chyba.textContent = "Vyplň všechna tři čísla.";
    return;
  }
  if (nadrz <= 0 || spotreba <= 0 || rezerva < 0) {
    chyba.textContent = "Čísla musí být kladná.";
    return;
  }
  if (rezerva >= nadrz) {
    chyba.textContent = "Rezerva musí být menší než celá nádrž.";
    return;
  }
  chyba.textContent = "";

  vyber({ vyrobce: "", model: nazev, rok: "", nadrz_l: nadrz, rezerva_l: rezerva, spotreba_l100km: spotreba, zdroj: "zadáno ručně" });
});

// =====================================================
// MODUL 2: tankování a stav nádrže
// =====================================================

// Spočítá, kolik paliva zbývá a jaký je dojezd
function spocitejStav() {
  var spotreba = vybrana.spotreba_l100km;
  var spotrebovano = stav.ujetoKm * spotreba / 100;
  var zbyva = Math.max(0, stav.litry - spotrebovano);

  return {
    zbyva: zbyva,
    dojezdCelkem: zbyva / spotreba * 100,
    dojezdDoRezervy: Math.max(0, (zbyva - vybrana.rezerva_l) / spotreba * 100),
    vRezerve: zbyva <= vybrana.rezerva_l
  };
}

function ulozStav() {
  uloz("stavNadrze", { klic: klicMotorky(vybrana), stav: stav });
}

function zobrazStav() {
  var karta = id("kartaStav");

  if (!stav) {
    karta.innerHTML = "Zatím není zadáno natankování. Stiskni „Natankováno do plna“.";
    return;
  }

  var v = spocitejStav();
  var html =
    "V nádrži odhadem: <b>" + cs(v.zbyva) + " l</b><br>" +
    "Ujeto od natankování: <b>" + cs(stav.ujetoKm) + " km</b><br>" +
    "Dojezd do rezervy: <b>" + Math.round(v.dojezdDoRezervy) + " km</b><br>" +
    "Dojezd celkem: <b>" + Math.round(v.dojezdCelkem) + " km</b>";

  if (v.vRezerve) {
    html += "<br><span class='varovani'>Jsi v rezervě. Zastav a natankuj.</span>";
  }
  if (!stav.doPlna) {
    html += "<br><small>Stav byl zadán ručně, výpočet je jen tak přesný jako tvůj odhad.</small>";
  }
  karta.innerHTML = html;
}

// Zobrazí nebo skryje celou sekci podle toho, jestli je vybraná motorka
function zobrazTankovani() {
  if (!vybrana) {
    id("sekceTankovani").className = "skryte";
    id("sekceJizda").className = "skryte";
    id("bezMotorky").className = "popisek";
    return;
  }
  id("sekceTankovani").className = "";
  id("sekceJizda").className = "";
  id("bezMotorky").className = "popisek skryte";
  zobrazStav();
}

// Tlačítko "Natankováno do plna"
id("tlacitkoPlna").addEventListener("click", function () {
  var chyba = id("chybaTankovani");
  chyba.textContent = "";
  id("kalibrace").className = "karta skryte";

  if (!vybrana) { chyba.textContent = "Nejdřív vyber motorku."; return; }

  // Nepovinné litry pro kalibraci
  var litryText = id("tLitry").value.trim();
  var litry = null;
  if (litryText !== "") {
    litry = naCislo(litryText);
    if (isNaN(litry) || litry <= 0) {
      chyba.textContent = "Litry musí být kladné číslo.";
      return;
    }
    if (litry > vybrana.nadrz_l * 1.05) {
      chyba.textContent = "Natankováno víc, než se vejde do nádrže (" + cs(vybrana.nadrz_l) + " l). Zkontroluj číslo.";
      return;
    }
  }

  // Kalibrace: předchozí tankování bylo do plna a od té doby se ujelo aspoň 30 km
  if (litry !== null && stav && stav.doPlna && stav.ujetoKm >= 30) {
    var namereno = litry / stav.ujetoKm * 100;
    if (namereno >= 1 && namereno <= 20) {
      navrhniKalibraci(namereno, stav.ujetoKm);
    } else {
      chyba.textContent = "Z těchto čísel vychází nepravděpodobná spotřeba (" + cs(namereno) + " l/100 km), kalibraci přeskakuji.";
    }
  }

  // Nová plná nádrž
  stav = { litry: vybrana.nadrz_l, ujetoKm: 0, doPlna: true, cas: new Date().toISOString() };
  ulozStav();
  id("tUjeto").value = "0";
  id("tLitry").value = "";
  id("tOdhad").value = "";
  zobrazStav();
});

// Zobrazí návrh nové spotřeby a dvě tlačítka
function navrhniKalibraci(namereno, ujeto) {
  var box = id("kalibrace");
  box.className = "karta";
  box.innerHTML =
    "<b>Naměřená spotřeba: " + cs(namereno) + " l/100 km</b><br>" +
    "(z " + cs(ujeto) + " ujetých km). Nyní používáš " + cs(vybrana.spotreba_l100km) + " l/100 km.<br>" +
    "<button id='kalPouzit' class='zelene'>Použít naměřenou hodnotu</button>" +
    "<button id='kalPonechat' class='sedy'>Ponechat původní</button>";

  id("kalPouzit").addEventListener("click", function () {
    vybrana.spotreba_l100km = Math.round(namereno * 10) / 10;
    vybrana.kalibrovano = true;
    uloz("vybranaMotorka", vybrana);
    box.className = "karta skryte";
    zobrazKartu();
    zobrazStav();
  });
  id("kalPonechat").addEventListener("click", function () {
    box.className = "karta skryte";
  });
}

// Tlačítko "Nastavit stav nádrže ručně"
id("tlacitkoCast").addEventListener("click", function () {
  var chyba = id("chybaTankovani");
  chyba.textContent = "";
  id("kalibrace").className = "karta skryte";

  if (!vybrana) { chyba.textContent = "Nejdřív vyber motorku."; return; }

  var odhad = naCislo(id("tOdhad").value);
  if (isNaN(odhad) || odhad < 0) {
    chyba.textContent = "Zadej počet litrů v nádrži (0 nebo víc).";
    return;
  }
  if (odhad > vybrana.nadrz_l) {
    chyba.textContent = "V nádrži nemůže být víc než " + cs(vybrana.nadrz_l) + " l.";
    return;
  }

  stav = { litry: odhad, ujetoKm: 0, doPlna: false, cas: new Date().toISOString() };
  ulozStav();
  id("tUjeto").value = "0";
  id("tLitry").value = "";
  zobrazStav();
});

// Ruční zadání ujetých km (dočasné, v modulu 3 doplní GPS)
id("tUjeto").addEventListener("input", function () {
  if (!stav) { return; }
  var km = naCislo(id("tUjeto").value);
  stav.ujetoKm = (isNaN(km) || km < 0) ? 0 : km;
  ulozStav();
  zobrazStav();
});

// =====================================================
// MODUL 3: GPS a ujetá vzdálenost
// =====================================================

// Nastavení filtru (hodnoty se dají měnit podle zkušebních jízd)
var MAX_PRESNOST_M = 30;    // body s horší přesností zahodíme
var MIN_POSUN_M = 8;        // menší posun bereme jako šum při stání
var MAX_RYCHLOST_MS = 70;   // rychlejší "skok" (252 km/h) je chyba GPS

var sledovani = null;       // číslo sledování z watchPosition (null = neběží)
var simulace = null;        // číslo časovače simulace (null = neběží)
var wakeLock = null;        // zámek displeje
var posledniBod = null;     // poslední započítaný bod
var bodyPrijate = 0;
var bodyZahozene = 0;
var odmitnutiPodSebou = 0;
var bylNaPozadi = false;
var gpsText = "";
var posledniPresnost = null;
var posledniRychlost = null;

// Vzdálenost mezi dvěma body na Zemi v metrech (vzorec Haversine)
function haversineM(lat1, lon1, lat2, lon2) {
  var R = 6371000;
  var rad = Math.PI / 180;
  var dLat = (lat2 - lat1) * rad;
  var dLon = (lon2 - lon1) * rad;
  var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
          Math.cos(lat1 * rad) * Math.cos(lat2 * rad) *
          Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function bezi() {
  return sledovani !== null || simulace !== null;
}

function resetStatistik() {
  posledniBod = null;
  bodyPrijate = 0;
  bodyZahozene = 0;
  odmitnutiPodSebou = 0;
  bylNaPozadi = false;
  posledniPresnost = null;
  posledniRychlost = null;
}

// Přepíše políčko "Ujeto km" podle GPS (pokud do něj zrovna nepíšeš)
function aktualizujUjeto() {
  if (document.activeElement !== id("tUjeto")) {
    id("tUjeto").value = cs(stav.ujetoKm);
  }
}

function zobrazGps() {
  var karta = id("kartaGps");
  if (!bezi() && gpsText === "") {
    karta.innerHTML = "GPS zatím neběží.";
    return;
  }

  var html = "GPS: <b>" + gpsText + "</b>";
  if (posledniPresnost !== null) {
    html += "<br>Přesnost: ± " + Math.round(posledniPresnost) + " m";
  }
  if (posledniRychlost !== null) {
    html += "<br>Rychlost: " + Math.round(posledniRychlost) + " km/h";
  }
  html += "<br>Body: přijaté " + bodyPrijate + ", zahozené " + bodyZahozene;
  if (bezi()) {
    html += "<br>Displej: " + (wakeLock ? "drží se zapnutý" : "nelze zamknout, nevypínej ho ručně");
  }
  if (bylNaPozadi) {
    html += "<br><span class='varovani'>Aplikace byla na pozadí, část kilometrů mohla chybět.</span>";
  }
  karta.innerHTML = html;
}

// Zpracuje jeden bod z GPS: filtr a přičtení vzdálenosti
function zpracujBod(bod) {
  if (!stav) { return; }
  posledniPresnost = bod.presnost;

  // 1) Nepřesný bod zahodíme
  if (bod.presnost > MAX_PRESNOST_M) {
    bodyZahozene++;
    zobrazGps();
    return;
  }

  // 2) První dobrý bod je jen výchozí
  if (!posledniBod) {
    posledniBod = bod;
    bodyPrijate++;
    zobrazGps();
    return;
  }

  var d = haversineM(posledniBod.lat, posledniBod.lon, bod.lat, bod.lon);
  var dt = (bod.cas - posledniBod.cas) / 1000;

  // 3) Malý posun = šum při stání (výchozí bod neměníme, posun se může nasbírat)
  var prah = Math.max(MIN_POSUN_M, bod.presnost);
  if (d < prah) {
    bodyZahozene++;
    zobrazGps();
    return;
  }

  // 4) Nemožně rychlý skok = chyba GPS
  if (dt > 0 && d / dt > MAX_RYCHLOST_MS) {
    bodyZahozene++;
    odmitnutiPodSebou++;
    if (odmitnutiPodSebou >= 5) {   // pět skoků po sobě: bereme nový bod jako výchozí
      posledniBod = bod;
      odmitnutiPodSebou = 0;
    }
    zobrazGps();
    return;
  }

  // 5) Bod je v pořádku, přičteme kilometry
  odmitnutiPodSebou = 0;
  stav.ujetoKm += d / 1000;
  posledniBod = bod;
  bodyPrijate++;
  if (bod.rychlost !== null && bod.rychlost !== undefined) {
    posledniRychlost = bod.rychlost * 3.6;
  } else if (dt > 0) {
    posledniRychlost = d / dt * 3.6;
  }

  ulozStav();
  aktualizujUjeto();
  zobrazStav();
  zobrazGps();
}

// ---------- Zámek displeje (Wake Lock) ----------
function zamkniDisplej() {
  try {
    if ("wakeLock" in navigator) {
      navigator.wakeLock.request("screen").then(function (zamek) {
        wakeLock = zamek;
        zobrazGps();
      }).catch(function () {
        wakeLock = null;
        zobrazGps();
      });
    }
  } catch (e) { wakeLock = null; }
}

function uvolniDisplej() {
  try { if (wakeLock) { wakeLock.release(); } } catch (e) {}
  wakeLock = null;
}

// Když se aplikace schová, telefon zámek displeje zruší. Po návratu ho zapneme znovu.
document.addEventListener("visibilitychange", function () {
  if (document.visibilityState === "hidden" && bezi()) {
    bylNaPozadi = true;
  }
  if (document.visibilityState === "visible" && sledovani !== null) {
    zamkniDisplej();
    zobrazGps();
  }
});

// ---------- Tlačítka ----------
function prepniTlacitka() {
  var bezici = bezi();
  id("tlacitkoStart").className = bezici ? "zelene skryte" : "zelene";
  id("tlacitkoSimulace").className = bezici ? "sedy skryte" : "sedy";
  id("tlacitkoStop").className = bezici ? "cervene" : "cervene skryte";
}

function muzuSpustit() {
  var chyba = id("chybaJizda");
  chyba.textContent = "";
  if (!vybrana || !stav) {
    chyba.textContent = "Nejdřív vyber motorku a zadej natankování (část 2).";
    return false;
  }
  return !bezi();
}

function spustSledovani() {
  if (!muzuSpustit()) { return; }

  if (!("geolocation" in navigator)) {
    id("chybaJizda").textContent = "Tento prohlížeč neumí GPS.";
    return;
  }

  resetStatistik();
  gpsText = "čekám na signál…";

  sledovani = navigator.geolocation.watchPosition(
    function (poloha) {
      gpsText = "sleduji polohu";
      zpracujBod({
        lat: poloha.coords.latitude,
        lon: poloha.coords.longitude,
        presnost: poloha.coords.accuracy,
        rychlost: poloha.coords.speed,
        cas: poloha.timestamp
      });
    },
    function (chyba) {
      if (chyba.code === 1) {
        gpsText = "poloha je zakázána";
        id("chybaJizda").textContent = "Přístup k poloze je odepřen. V Chrome klepni na zámek vedle adresy, Oprávnění, a povol polohu.";
        zastavSledovani(true);
        return;
      }
      gpsText = (chyba.code === 2) ? "poloha není dostupná (slabý signál)" : "vypršel čas čekání na GPS, zkouším dál";
      zobrazGps();
    },
    { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }
  );

  zamkniDisplej();
  prepniTlacitka();
  zobrazGps();
}

// Simulace jízdy: každou sekundu posune bod o cca 20 m (72 km/h)
function spustSimulaci() {
  if (!muzuSpustit()) { return; }

  resetStatistik();
  gpsText = "SIMULACE 72 km/h";
  var lat = 50.0;
  var lon = 14.4;

  simulace = setInterval(function () {
    lat += 0.00018;
    zpracujBod({ lat: lat, lon: lon, presnost: 5, rychlost: 20, cas: Date.now() });
  }, 1000);

  prepniTlacitka();
  zobrazGps();
}

// zachovatChybu = true nesmaže chybovou hlášku (po odepření polohy)
function zastavSledovani(zachovatChybu) {
  if (sledovani !== null) {
    navigator.geolocation.clearWatch(sledovani);
    sledovani = null;
  }
  if (simulace !== null) {
    clearInterval(simulace);
    simulace = null;
  }
  uvolniDisplej();
  posledniBod = null;
  if (!zachovatChybu) { gpsText = "zastaveno"; }
  prepniTlacitka();
  zobrazGps();
  if (stav) { ulozStav(); }
}

id("tlacitkoStart").addEventListener("click", spustSledovani);
id("tlacitkoSimulace").addEventListener("click", spustSimulaci);
id("tlacitkoStop").addEventListener("click", function () { zastavSledovani(false); });

// =====================================================
// Test hlasu
// =====================================================
function najdiCeskyHlas() {
  var hlasy = window.speechSynthesis.getVoices();
  for (var i = 0; i < hlasy.length; i++) {
    if (hlasy[i].lang && hlasy[i].lang.toLowerCase().indexOf("cs") === 0) {
      return hlasy[i];
    }
  }
  return null;
}

function rekni(text) {
  var stavHlasu = id("stav");

  if (!("speechSynthesis" in window)) {
    stavHlasu.textContent = "Tento prohlížeč neumí hlasový výstup.";
    return;
  }

  var veta = new SpeechSynthesisUtterance(text);
  veta.lang = "cs-CZ";
  veta.rate = 0.9;

  var hlas = najdiCeskyHlas();
  if (hlas) {
    veta.voice = hlas;
    stavHlasu.textContent = "Mluvím. Použitý hlas: " + hlas.name;
  } else {
    stavHlasu.textContent = "Mluvím, ale český hlas jsem nenašla. Zkontroluj v nastavení Androidu Převod textu na řeč a doinstaluj češtinu.";
  }

  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(veta);
}

id("tlacitko").addEventListener("click", function () {
  rekni("Pozor, zbývá přibližně šedesát kilometrů.");
});

if ("speechSynthesis" in window) {
  window.speechSynthesis.onvoiceschanged = function () {};
}

// =====================================================
// Start aplikace: obnovení uloženého stavu
// =====================================================
vybrana = nacti("vybranaMotorka");

var ulozeny = nacti("stavNadrze");
if (vybrana && ulozeny && ulozeny.klic === klicMotorky(vybrana)) {
  stav = ulozeny.stav;
  id("tUjeto").value = stav ? cs(stav.ujetoKm) : "";
}

vykresliSeznam();
zobrazKartu();
zobrazTankovani();
