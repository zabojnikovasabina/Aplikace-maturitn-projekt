// =====================================================
// MotoDojezd: logika aplikace (app.js)
// Části: účet jezdce, 1 motorka, 2 tankování a dojezd, 3 GPS, 4 hlasové varování, 5 trasa a historie
// =====================================================

// ---------- Pomocné funkce ----------

// Odstraní diakritiku a velká písmena, aby šlo hledat "honda" i "Hóndá"
function normalizuj(text) {
  return text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

// Převede "17,5" na číslo 17.5
function naCislo(text) {
  return parseFloat(String(text).replace(",", ".").trim());
}

// Formát čísla s desetinnou čárkou, zaokrouhleno na 0,1
function cs(cislo) {
  return String(Math.round(cislo * 10) / 10).replace(".", ",");
}

// Číslo do políčka (17.5 -> "17,5") bez zaokrouhlení
function doPole(cislo) {
  return String(cislo).replace(".", ",");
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
var vybrana = null;       // uložená motorka
var stav = null;          // stav nádrže: { litry, ujetoKm, doPlna, varovaniDojezd, varovaniRezerva, cas }
var rozpracovana = null;  // motorka vybraná ze seznamu při zadávání
var ucetRezim = "registrace";

function klicMotorky(m) {
  return m ? (m.vyrobce + "|" + m.model + "|" + m.rok) : "";
}

function najdiVMotorkach(m) {
  for (var i = 0; i < MOTORKY.length; i++) {
    if (klicMotorky(MOTORKY[i]) === klicMotorky(m)) { return MOTORKY[i]; }
  }
  return null;
}

// =====================================================
// Přepínání obrazovek
// =====================================================
var OBRAZOVKY = ["obrUcet", "obrMotorka", "obrDojezd", "obrJizda", "obrHistorie"];

function ukazObrazovku(nazev) {
  OBRAZOVKY.forEach(function (o) {
    id(o).classList.toggle("skryte", o !== nazev);
  });
  if (nazev === "obrDojezd") { aktualizujTlacitkoHistorie(); }
  window.scrollTo(0, 0);
}

// Podle uloženého stavu rozhodne, kterou obrazovku ukázat
function rozhodniObrazovku() {
  var profil = nacti("profil");
  var prihlasen = nacti("prihlasen") === true;

  if (!profil) {
    nastavUcetRezim("registrace");
    ukazObrazovku("obrUcet");
  } else if (!prihlasen) {
    nastavUcetRezim("prihlaseni");
    ukazObrazovku("obrUcet");
  } else if (!vybrana) {
    otevriMotorku(false);
  } else if (nacti("cekajiciJizda")) {
    ukazJizdu(nacti("cekajiciJizda"), false);   // neuložená jízda čeká na rozhodnutí
  } else {
    zobrazStav();
    ukazObrazovku("obrDojezd");
  }
}

// =====================================================
// ÚČET JEZDCE (jen v tomto telefonu: jméno a heslo)
// Heslo se neukládá, ukládá se jen jeho otisk (SHA-256 se solí).
// Je to zámek na tomto telefonu, ne internetový účet.
// =====================================================

function nahodnaSul() {
  try {
    var a = new Uint8Array(8);
    crypto.getRandomValues(a);
    return Array.prototype.map.call(a, function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
  } catch (e) {
    return String(Math.random()).slice(2) + String(Date.now());
  }
}

function hashHesla(sul, heslo) {
  var text = sul + ":" + heslo;
  try {
    if (window.crypto && crypto.subtle) {
      var data = new TextEncoder().encode(text);
      return crypto.subtle.digest("SHA-256", data).then(function (buf) {
        return Array.prototype.map.call(new Uint8Array(buf), function (b) {
          return ("0" + b.toString(16)).slice(-2);
        }).join("");
      });
    }
  } catch (e) {}
  // Záložní jednoduchý otisk pro starý prohlížeč bez crypto.subtle
  var h = 5381;
  for (var i = 0; i < text.length; i++) { h = ((h << 5) + h + text.charCodeAt(i)) | 0; }
  return Promise.resolve("slabe-" + (h >>> 0).toString(16));
}

function nastavUcetRezim(rezim) {
  ucetRezim = rezim;
  var profil = nacti("profil");
  var registrace = rezim === "registrace";

  id("ucetCislo").classList.toggle("skryte", !registrace);
  id("ucetZ").classList.toggle("skryte", !registrace);
  id("ucetStitek").textContent = registrace ? "Jezdec" : "Přihlášení";
  id("ucetNadpis").textContent = registrace ? "Kdo pojede?" : "Vítej zpět";
  id("ucetPopis").textContent = registrace
    ? "Účet jezdce je jen v tomto telefonu. Motorku přidáš v dalším kroku."
    : "Přihlas se jménem a heslem, které jsi zadala v tomto telefonu.";
  id("tlacitkoUcetText").textContent = registrace ? "Pokračovat" : "Přihlásit se";
  id("smazProfilLogin").classList.toggle("skryte", registrace);
  id("chybaUcet").textContent = "";
  id("uHeslo").value = "";
  id("uJmeno").value = (!registrace && profil) ? profil.jmeno : "";
}

function ucetKlik() {
  var jmeno = id("uJmeno").value.trim();
  var heslo = id("uHeslo").value;
  var chyba = id("chybaUcet");
  chyba.textContent = "";

  if (ucetRezim === "registrace") {
    if (jmeno.length < 1) { chyba.textContent = "Napiš jméno nebo přezdívku."; return; }
    if (heslo.length < 4) { chyba.textContent = "Heslo musí mít aspoň 4 znaky."; return; }

    var sul = nahodnaSul();
    hashHesla(sul, heslo).then(function (hash) {
      uloz("profil", { jmeno: jmeno, sul: sul, hash: hash });
      uloz("prihlasen", true);
      id("uHeslo").value = "";
      rozhodniObrazovku();
    });
    return;
  }

  // Přihlášení
  var profil = nacti("profil");
  if (!profil) { rozhodniObrazovku(); return; }
  hashHesla(profil.sul, heslo).then(function (hash) {
    if (normalizuj(jmeno) === normalizuj(profil.jmeno) && hash === profil.hash) {
      uloz("prihlasen", true);
      id("uHeslo").value = "";
      rozhodniObrazovku();
    } else {
      chyba.textContent = "Jméno nebo heslo nesedí.";
    }
  });
}

function odhlasSe() {
  if (bezi()) {
    zastavSledovani(false);
    var rozjeta = dokonciJizdu();
    if (rozjeta) { uloz("cekajiciJizda", rozjeta); }
  }
  zastavSledovani(false);
  uloz("prihlasen", false);
  rozhodniObrazovku();
}

// Smaže profil, motorku i stav nádrže z tohoto telefonu
function smazVse() {
  var jisty = window.confirm("Opravdu smazat profil, motorku, stav nádrže i historii jízd z tohoto telefonu? Nejde to vrátit.");
  if (!jisty) { return; }
  zastavSledovani(false);
  smaz("profil");
  smaz("prihlasen");
  smaz("vybranaMotorka");
  smaz("stavNadrze");
  smaz("historieJizd");
  smaz("cekajiciJizda");
  smaz("rozjetaJizda");
  aktualniJizda = null;
  zobrazenaJizda = null;
  vybrana = null;
  stav = null;
  rozpracovana = null;
  rozhodniObrazovku();
}

id("tlacitkoUcet").addEventListener("click", ucetKlik);
["uJmeno", "uHeslo"].forEach(function (pole) {
  id(pole).addEventListener("keydown", function (udalost) {
    if (udalost.key === "Enter") { ucetKlik(); }
  });
});
id("smazProfilLogin").addEventListener("click", smazVse);
id("smazProfilPanel").addEventListener("click", smazVse);
id("odhlasit").addEventListener("click", odhlasSe);

// =====================================================
// MODUL 1: motorka (výběr ze seznamu nebo vlastní hodnoty)
// =====================================================

function otevriMotorku(zmena) {
  id("zrusitZmenu").classList.toggle("skryte", !(zmena && vybrana));
  id("chyba").textContent = "";
  id("hledat").value = "";

  if (zmena && vybrana) {
    rozpracovana = najdiVMotorkach(vybrana);
    naplnFormular(vybrana);
  } else {
    rozpracovana = null;
    naplnFormular(null);
  }
  vykresliSeznam();
  aktualizujNahled();
  ukazObrazovku("obrMotorka");
}

function naplnFormular(m) {
  id("vNazev").value = m ? (m.vyrobce ? m.vyrobce + " " + m.model : m.model) : "";
  id("vNadrz").value = m ? doPole(m.nadrz_l) : "";
  id("vRezerva").value = m ? doPole(m.rezerva_l) : "";
  id("vSpotreba").value = m ? doPole(m.spotreba_l100km) : "";
}

// Živý náhled dojezdu při psaní čísel
function aktualizujNahled() {
  var nadrz = naCislo(id("vNadrz").value);
  var rezerva = naCislo(id("vRezerva").value);
  var spotreba = naCislo(id("vSpotreba").value);

  var plna = "–";
  var doRezervy = "–";
  if (!isNaN(nadrz) && !isNaN(spotreba) && nadrz > 0 && spotreba > 0) {
    plna = String(Math.round(nadrz / spotreba * 100));
    if (!isNaN(rezerva) && rezerva >= 0 && rezerva < nadrz) {
      doRezervy = String(Math.round((nadrz - rezerva) / spotreba * 100));
    }
  }
  id("nahledPlna").textContent = plna;
  id("nahledRezerva").textContent = doRezervy;
}

["vNadrz", "vRezerva", "vSpotreba"].forEach(function (pole) {
  id(pole).addEventListener("input", aktualizujNahled);
});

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
    li.className = "polozka" + (rozpracovana && klicMotorky(rozpracovana) === klicMotorky(m) ? " aktivni" : "");

    if (m.foto) {
      var nahled = document.createElement("img");
      nahled.className = "nahled-foto";
      nahled.src = m.foto;
      nahled.alt = "";
      nahled.onerror = function () { nahled.remove(); };
      li.appendChild(nahled);
    }

    var popis = document.createElement("div");
    var nazev = document.createElement("div");
    nazev.className = "polozka-nazev";
    nazev.textContent = m.vyrobce + " " + m.model;
    var rok = document.createElement("div");
    rok.className = "polozka-rok";
    rok.textContent = m.rok + " · nádrž " + doPole(m.nadrz_l) + " l";
    popis.appendChild(nazev);
    popis.appendChild(rok);
    li.appendChild(popis);

    li.addEventListener("click", function () {
      rozpracovana = m;
      naplnFormular(m);
      aktualizujNahled();
      id("chyba").textContent = "";
      vykresliSeznam();
      id("vNazev").scrollIntoView({ behavior: "smooth", block: "center" });
    });
    seznam.appendChild(li);
  });

  if (nalezeno === 0) {
    var prazdne = document.createElement("li");
    prazdne.className = "polozka";
    prazdne.textContent = "Nic nenalezeno. Zadej vlastní hodnoty níže.";
    seznam.appendChild(prazdne);
  }
}

id("hledat").addEventListener("input", vykresliSeznam);

// Uložení motorky
id("tlacitkoPouzit").addEventListener("click", function () {
  var nazevPole = id("vNazev").value.trim();
  var nadrz = naCislo(id("vNadrz").value);
  var rezerva = naCislo(id("vRezerva").value);
  var spotreba = naCislo(id("vSpotreba").value);
  var chyba = id("chyba");

  if (isNaN(nadrz) || isNaN(rezerva) || isNaN(spotreba)) {
    chyba.textContent = "Vyplň objem nádrže, rezervu i spotřebu.";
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

  // Pokud zůstal název ze seznamu, zachováme výrobce, rok, zdroj a fotku
  var vzor = rozpracovana;
  var stejnyNazev = !!vzor && nazevPole === vzor.vyrobce + " " + vzor.model;

  ulozMotorku({
    vyrobce: stejnyNazev ? vzor.vyrobce : "",
    model: stejnyNazev ? vzor.model : (nazevPole || "Moje motorka"),
    rok: stejnyNazev ? vzor.rok : "",
    nadrz_l: nadrz,
    rezerva_l: rezerva,
    spotreba_l100km: spotreba,
    zdroj: stejnyNazev ? vzor.zdroj : "zadáno ručně",
    foto: stejnyNazev ? (vzor.foto || "") : ""
  });
});

id("zrusitZmenu").addEventListener("click", rozhodniObrazovku);

function ulozMotorku(motorka) {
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
  rozhodniObrazovku();
}

// =====================================================
// MODUL 2: tankování, stav nádrže a obrazovka dojezdu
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

// Nastaví kruhový segment: délka a posun začátku (v jednotkách SVG)
function nastavSegment(prvek, delka, posun, obvod) {
  prvek.setAttribute("stroke-dasharray", Math.max(0, delka) + " " + obvod);
  prvek.setAttribute("stroke-dashoffset", String(-posun));
}

// Nakreslí kruhový ukazatel: rezerva (indigo) je u začátku, palivo (rez) za ní
function vykresliKruh(v) {
  var polomer = 118;
  var obvod = 2 * Math.PI * polomer;
  var oblouk = 0.75 * obvod;            // ukazatel je 270 stupňů
  var nadrz = vybrana.nadrz_l;
  var rez = vybrana.rezerva_l;
  var zbyva = v ? v.zbyva : 0;

  var rezervaCela = rez / nadrz * oblouk;
  nastavSegment(id("kruhRezerva"), Math.min(zbyva, rez) / nadrz * oblouk, 0, obvod);
  nastavSegment(id("kruhPouzitelne"), Math.max(0, zbyva - rez) / nadrz * oblouk, rezervaCela, obvod);

  // Tenká značka vnější rezervy
  var obvodVnejsi = 2 * Math.PI * 138;
  nastavSegment(id("kruhZnacka"), rez / nadrz * 0.75 * obvodVnejsi, 0, obvodVnejsi);

  id("kruhCislo").textContent = v ? String(Math.round(v.dojezdCelkem)) : "–";
  id("kruhProcenta").textContent = v ? Math.round(zbyva / nadrz * 100) + " %" : "";
  id("legPalivo").textContent = v ? cs(Math.max(0, zbyva - rez)) + " l" : "–";
  id("legRezerva").textContent = cs(rez) + " l";
  id("kruhSvg").setAttribute("aria-label", v
    ? "V nádrži zbývá " + Math.round(zbyva / nadrz * 100) + " procent paliva, dojezd " + Math.round(v.dojezdCelkem) + " kilometrů"
    : "Stav nádrže zatím není zadán");
}

// Nakreslí trasu přes dunu: ujeto (rez), do rezervy (indigo), rezerva (tečky)
function vykresliTrasu(v) {
  var ujeto = stav ? stav.ujetoKm : 0;
  var zbyva = v ? v.dojezdCelkem : 0;
  var rezervaKm = vybrana.rezerva_l / vybrana.spotreba_l100km * 100;
  var kRezerve = v ? Math.max(0, zbyva - rezervaKm) : 0;
  var celkem = ujeto + zbyva;

  var fU = celkem > 0 ? ujeto / celkem * 100 : 0;
  var fR = celkem > 0 ? (ujeto + kRezerve) / celkem * 100 : 0;

  id("trasaCislo").textContent = v ? String(Math.round(zbyva)) : "–";

  var ujetoCara = id("trasaUjeto");
  var rezervaCara = id("trasaDoRezervy");
  ujetoCara.style.strokeDasharray = fU + " 200";
  ujetoCara.style.strokeOpacity = fU < 0.5 ? "0" : "1";
  rezervaCara.style.strokeDasharray = fR + " 200";
  rezervaCara.style.strokeOpacity = fR < 0.5 ? "0" : "1";

  id("trasaPolohaBod").style.display = v ? "" : "none";
  id("trasaRezBod").style.display = v ? "" : "none";

  // Poloha bodů na křivce
  try {
    var cesta = id("trasaTecky");
    var delka = cesta.getTotalLength();
    if (delka > 0 && v) {
      var poloha = cesta.getPointAtLength(delka * fU / 100);
      var rezBod = cesta.getPointAtLength(delka * fR / 100);
      id("trasaPolohaBod").setAttribute("cx", poloha.x);
      id("trasaPolohaBod").setAttribute("cy", poloha.y);
      id("trasaRezBod").setAttribute("cx", rezBod.x);
      id("trasaRezBod").setAttribute("cy", rezBod.y);
    }
  } catch (e) {}

  id("trasaSvg").setAttribute("aria-label", v
    ? "Trasa na jednu nádrž: ujeto " + Math.round(ujeto) + " kilometrů, do rezervy " + Math.round(kRezerve) + " kilometrů, rezerva " + Math.round(Math.min(zbyva, rezervaKm)) + " kilometrů"
    : "Trasa na jednu nádrž");
}

// Přepne pohled Kruh / Trasa
function prepniPohled(pohled) {
  var kruh = pohled === "kruh";
  id("pohledKruh").classList.toggle("skryte", !kruh);
  id("pohledTrasa").classList.toggle("skryte", kruh);
  id("zalKruh").classList.toggle("aktivni", kruh);
  id("zalTrasa").classList.toggle("aktivni", !kruh);
  id("zalKruh").setAttribute("aria-selected", String(kruh));
  id("zalTrasa").setAttribute("aria-selected", String(!kruh));
  zobrazStav();
}

id("zalKruh").addEventListener("click", function () { prepniPohled("kruh"); });
id("zalTrasa").addEventListener("click", function () { prepniPohled("trasa"); });

// Vykreslí celou obrazovku dojezdu (hlavička, kruh, trasa, karty, texty)
function zobrazStav() {
  if (!vybrana) { return; }

  var profil = nacti("profil");
  var nazev = vybrana.vyrobce ? vybrana.vyrobce + " " + vybrana.model : vybrana.model;
  id("nazevMotorky").textContent = nazev;
  id("pozdrav").textContent = profil ? "Ahoj, " + profil.jmeno : "Moje motorka";
  id("profilJmeno").textContent = profil ? profil.jmeno : "–";

  var foto = id("fotoMotorky");
  if (vybrana.foto) {
    if (foto.getAttribute("src") !== vybrana.foto) {
      foto.classList.add("skryte");
      foto.onload = function () { foto.classList.remove("skryte"); };
      foto.onerror = function () { foto.classList.add("skryte"); };
      foto.src = vybrana.foto;
    }
  } else {
    foto.classList.add("skryte");
    foto.removeAttribute("src");
  }

  var v = stav ? spocitejStav() : null;
  vykresliKruh(v);
  vykresliTrasu(v);

  id("kartaDoRezervy").textContent = v ? String(Math.round(v.dojezdDoRezervy)) : "–";
  id("kartaVNadrzi").textContent = v ? cs(v.zbyva) : "–";
  id("kartaUjeto").textContent = stav ? (stav.ujetoKm < 100 ? cs(stav.ujetoKm) : String(Math.round(stav.ujetoKm))) : "–";

  var text = "";
  if (!stav) {
    text = "Zatím není zadáno natankování. Po natankování stiskni „Natankováno do plna“.";
  } else {
    if (v.vRezerve) {
      text += "<span class='varovani'>Jsi v rezervě. Zastav a natankuj.</span><br>";
    }
    if (stav.varovaniDojezd || stav.varovaniRezerva) {
      text += "Hlasové upozornění už zaznělo.<br>";
    }
    if (!stav.doPlna) {
      text += "Stav byl zadán ručně, výpočet je jen tak přesný jako tvůj odhad.";
    }
  }
  id("kartaStav").innerHTML = text;

  aktualizujStitek();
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

  // Nová plná nádrž (hlasová upozornění se znovu povolí)
  stav = { litry: vybrana.nadrz_l, ujetoKm: 0, doPlna: true, varovaniDojezd: false, varovaniRezerva: false, cas: new Date().toISOString() };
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
    "<button id='kalPouzit' class='tlacitko tlacitko-rez'>Použít naměřenou hodnotu</button>" +
    "<button id='kalPonechat' class='tlacitko tlacitko-vedlejsi'>Ponechat původní</button>";

  id("kalPouzit").addEventListener("click", function () {
    vybrana.spotreba_l100km = Math.round(namereno * 10) / 10;
    uloz("vybranaMotorka", vybrana);
    box.className = "karta skryte";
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

  stav = { litry: odhad, ujetoKm: 0, doPlna: false, varovaniDojezd: false, varovaniRezerva: false, cas: new Date().toISOString() };
  ulozStav();
  id("tUjeto").value = "0";
  id("tLitry").value = "";
  zobrazStav();
});

// Ruční zadání ujetých km (GPS ho přepisuje samo, tohle slouží k opravě)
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

// Štítek "GPS živě" v hlavičce
function aktualizujStitek() {
  var stitek = id("gpsStitek");
  var text = "GPS vypnuto";
  if (simulace !== null) {
    text = "Simulace";
  } else if (sledovani !== null) {
    text = posledniPresnost === null ? "Čekám na GPS" : "GPS živě";
  }
  stitek.classList.toggle("zive", bezi());
  id("gpsStitekText").textContent = text;
}

// Přepíše políčko "Ujeto km" podle GPS (pokud do něj zrovna nepíšeš)
function aktualizujUjeto() {
  if (document.activeElement !== id("tUjeto")) {
    id("tUjeto").value = cs(stav.ujetoKm);
  }
}

function zobrazGps() {
  aktualizujStitek();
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
    zaznamenejBod(bod, 0, 0, false);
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
      zaznamenejBod(bod, 0, 0, true);   // v trase vznikne mezera
      odmitnutiPodSebou = 0;
    }
    zobrazGps();
    return;
  }

  // 5) Bod je v pořádku, přičteme kilometry
  odmitnutiPodSebou = 0;
  stav.ujetoKm += d / 1000;
  posledniBod = bod;
  zaznamenejBod(bod, d, dt, false);
  bodyPrijate++;
  if (bod.rychlost !== null && bod.rychlost !== undefined) {
    posledniRychlost = bod.rychlost * 3.6;
  } else if (dt > 0) {
    posledniRychlost = d / dt * 3.6;
  }

  ulozStav();
  aktualizujUjeto();
  zkontrolujVarovani();   // modul 4: případné hlasové upozornění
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
  id("tlacitkoStart").classList.toggle("skryte", bezici);
  id("tlacitkoStop").classList.toggle("skryte", !bezici);
  id("tlacitkoSimulace").classList.toggle("skryte", bezici);
  aktualizujStitek();
}

function muzuSpustit() {
  var chyba = id("chybaJizda");
  chyba.textContent = "";
  if (!vybrana || !stav) {
    chyba.textContent = "Nejdřív zadej natankování („Natankováno do plna“).";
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

  odemkniZvuk();   // modul 4: povolí zvuk (telefon to vyžaduje po klepnutí)
  resetStatistik();
  zacniZaznam(false);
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

  odemkniZvuk();
  resetStatistik();
  zacniZaznam(true);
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
  if (stav && vybrana) { ulozStav(); }
}

id("tlacitkoStart").addEventListener("click", spustSledovani);
id("tlacitkoSimulace").addEventListener("click", spustSimulaci);

// =====================================================
// MODUL 4: hlasová varování (dvě upozornění na jednu nádrž)
// =====================================================

// 1. upozornění: celkový dojezd klesne na tuto hodnotu (km)
var PRAH_VAROVANI_KM = 60;
// 2. upozornění: do rezervy zbývá tolik km nebo méně
var PRAH_BLIZI_SE_REZERVA_KM = 10;

var audioKontext = null;

// Telefon pustí zvuk až po klepnutí uživatele. Při Startu proto zvuk "odemkneme".
function odemkniZvuk() {
  try {
    audioKontext = audioKontext || new (window.AudioContext || window.webkitAudioContext)();
    if (audioKontext.state === "suspended") { audioKontext.resume(); }
  } catch (e) {}
  try {
    var ticho = new SpeechSynthesisUtterance(" ");
    ticho.volume = 0;
    window.speechSynthesis.speak(ticho);
  } catch (e) {}
}

// Dvě krátká pípnutí. Upoutají pozornost a intercom se stihne "probudit",
// takže se neztratí začátek věty. Potom zavolá funkci hotovo.
function pipni(hotovo) {
  try {
    audioKontext = audioKontext || new (window.AudioContext || window.webkitAudioContext)();
    var ctx = audioKontext;
    if (ctx.state === "suspended") { ctx.resume(); }
    var t = ctx.currentTime;
    [0, 0.22].forEach(function (posun) {
      var osc = ctx.createOscillator();
      var zisk = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = 880;
      zisk.gain.setValueAtTime(0.0001, t + posun);
      zisk.gain.exponentialRampToValueAtTime(0.4, t + posun + 0.02);
      zisk.gain.exponentialRampToValueAtTime(0.0001, t + posun + 0.16);
      osc.connect(zisk);
      zisk.connect(ctx.destination);
      osc.start(t + posun);
      osc.stop(t + posun + 0.18);
    });
    setTimeout(hotovo, 650);
  } catch (e) {
    hotovo();
  }
}

// Najde český hlas, pokud ho telefon má
function najdiCeskyHlas() {
  var hlasy = window.speechSynthesis.getVoices();
  for (var i = 0; i < hlasy.length; i++) {
    if (hlasy[i].lang && hlasy[i].lang.toLowerCase().indexOf("cs") === 0) {
      return hlasy[i];
    }
  }
  return null;
}

// Řekne jednu nebo víc vět za sebou (česky, mírně pomaleji kvůli hluku v helmě)
function rekniVice(texty) {
  var stavHlasu = id("stav");

  if (!("speechSynthesis" in window)) {
    stavHlasu.textContent = "Tento prohlížeč neumí hlasový výstup.";
    return;
  }

  var hlas = najdiCeskyHlas();
  stavHlasu.textContent = hlas
    ? "Mluvím. Použitý hlas: " + hlas.name
    : "Mluvím, ale český hlas jsem nenašla. Zkontroluj v nastavení Androidu Převod textu na řeč a doinstaluj češtinu.";

  window.speechSynthesis.cancel();
  texty.forEach(function (text) {
    var veta = new SpeechSynthesisUtterance(text);
    veta.lang = "cs-CZ";
    veta.rate = 0.9;
    veta.pitch = 1;
    veta.volume = 1;
    if (hlas) { veta.voice = hlas; }
    window.speechSynthesis.speak(veta);
  });
}

// Dojezd zaokrouhlený na 5 km jako část věty
function dojezdVeta(km) {
  var k5 = Math.round(km / 5) * 5;
  return k5 >= 5 ? "přibližně " + k5 + " kilometrů" : "méně než pět kilometrů";
}

// 1. upozornění: dojezd
function textDojezd(v) {
  return "Pozor. " + (v.vRezerve ? "Jsi v rezervě. " : "") +
    "Dojezd " + dojezdVeta(v.dojezdCelkem) + ". Natankuj při nejbližší příležitosti.";
}

// 2. upozornění: blíží se rezerva (nebo už v ní jsi)
function textRezerva(v) {
  if (v.vRezerve) {
    return "Pozor. Jsi v rezervě. Dojezd " + dojezdVeta(v.dojezdCelkem) + ". Natankuj při nejbližší příležitosti.";
  }
  return "Pozor. Blíží se rezerva. Do rezervy zbývá " + dojezdVeta(v.dojezdDoRezervy) + ".";
}

// Pípnutí a pak věty
function rekniVarovani(texty) {
  pipni(function () { rekniVice(texty); });
}

// Zavolá se při každém započítaném bodu z GPS. Každé upozornění zazní jednou na tank.
function zkontrolujVarovani() {
  if (!stav || !vybrana || !bezi()) { return; }

  var v = spocitejStav();
  var podPrahem = v.dojezdCelkem <= PRAH_VAROVANI_KM;
  var blizkoRezerva = v.dojezdDoRezervy <= PRAH_BLIZI_SE_REZERVA_KM;
  var chceDojezd = podPrahem && !stav.varovaniDojezd;
  var chceRezerva = blizkoRezerva && !stav.varovaniRezerva;
  if (!chceDojezd && !chceRezerva) { return; }

  // Splněná podmínka se označí jako vyslaná, aby se nic neopakovalo
  if (podPrahem) { stav.varovaniDojezd = true; }
  if (blizkoRezerva) { stav.varovaniRezerva = true; }
  ulozStav();

  var text;
  if (chceDojezd && chceRezerva && !v.vRezerve) {
    // Obě podmínky najednou: jedna společná věta
    text = "Pozor. Blíží se rezerva. Do rezervy zbývá " + dojezdVeta(v.dojezdDoRezervy) +
      ". Celkový dojezd " + dojezdVeta(v.dojezdCelkem) + ".";
  } else if (chceRezerva) {
    text = textRezerva(v);
  } else {
    text = textDojezd(v);
  }
  rekniVarovani([text]);
}

// Tlačítko Test hlasu přehraje obě varování, aby sis je poslechla v helmě
id("tlacitko").addEventListener("click", function () {
  odemkniZvuk();
  rekniVarovani([
    textDojezd({ dojezdCelkem: PRAH_VAROVANI_KM, vRezerve: false }),
    textRezerva({ dojezdDoRezervy: PRAH_BLIZI_SE_REZERVA_KM, dojezdCelkem: PRAH_BLIZI_SE_REZERVA_KM + 40, vRezerve: false })
  ]);
});

if ("speechSynthesis" in window) {
  window.speechSynthesis.onvoiceschanged = function () {};
}

// =====================================================
// MODUL 5: záznam trasy, výsledek jízdy a historie
// Trasa se kreslí bez mapy, jen čára v barvách aplikace.
// Ukládají se jen body (zeměpisná šířka a délka), obrázek se z nich vždy překreslí.
// =====================================================

var KROK_BODU_M = 25;        // do trasy zapíšeme bod nejdřív po 25 m
var MAX_BODU_ZAZNAM = 5000;  // při překročení se body prořídí
var MAX_BODU_ULOZENI = 800;  // jedna uložená jízda má nejvýš tolik bodů
var MAX_JIZD = 60;           // nejstarší jízdy se po překročení mažou
var MEZERA_S = 90;           // delší pauza mezi body = mezera v záznamu
var MEZERA_M = 400;          // delší skok mezi body = mezera v záznamu

var aktualniJizda = null;    // jízda, která se právě zaznamenává
var zobrazenaJizda = null;   // jízda na obrazovce výsledku / detailu
var zobrazenaJeUlozena = false;

// ---------- Záznam během jízdy ----------
function zacniZaznam(jeSimulace) {
  var nazev = vybrana ? (vybrana.vyrobce ? vybrana.vyrobce + " " + vybrana.model : vybrana.model) : "";
  aktualniJizda = {
    zacatek: Date.now(), prvniCas: null, konec: null, motorka: nazev, simulace: !!jeSimulace,
    km: 0, pohybS: 0, maxKmh: 0, krok: KROK_BODU_M, body: [], posledni: null, pocet: 0
  };
  smaz("cekajiciJizda");
  smaz("rozjetaJizda");
}

// d = metrů od minulého bodu, dt = vteřin od minulého bodu, vynucenaMezera = skok po chybě GPS
function zaznamenejBod(bod, d, dt, vynucenaMezera) {
  var j = aktualniJizda;
  if (!j) { return; }
  if (j.prvniCas === null) { j.prvniCas = bod.cas; }
  j.konec = bod.cas;

  var mezera = !!vynucenaMezera || (d > 0 && (dt > MEZERA_S || d > MEZERA_M));
  if (d > 0 && !vynucenaMezera) {
    j.km += d / 1000;
    if (dt > 0 && dt <= 120 && d / dt >= 0.5) { j.pohybS += dt; }
    var kmh = 0;
    if (bod.rychlost !== null && bod.rychlost !== undefined && bod.rychlost >= 0) {
      kmh = bod.rychlost * 3.6;
    } else if (dt >= 0.5) {
      kmh = d / dt * 3.6;
    }
    if (kmh > j.maxKmh && kmh < 250) { j.maxKmh = kmh; }
  }

  var bodZaznam = [Math.round(bod.lat * 1e6) / 1e6, Math.round(bod.lon * 1e6) / 1e6, mezera ? 1 : 0];
  j.posledni = bodZaznam;
  var p = j.body.length ? j.body[j.body.length - 1] : null;
  if (!p || mezera || haversineM(p[0], p[1], bod.lat, bod.lon) >= j.krok) {
    j.body.push(bodZaznam);
    j.posledni = null;
  }

  // Příliš mnoho bodů: vyhodíme každý druhý a zdvojnásobíme rozestup
  if (j.body.length > MAX_BODU_ZAZNAM) {
    j.body = j.body.filter(function (b, i) { return i % 2 === 0 || b[2] === 1 || i === j.body.length - 1; });
    j.krok *= 2;
  }

  j.pocet++;
  if (j.pocet % 40 === 0) { uloz("rozjetaJizda", j); }   // pojistka, kdyby telefon aplikaci zavřel
}

// Prořídí body na nejvýš "max", mezery v záznamu zachová
function ztencitBody(body, max) {
  var n = body.length;
  if (n <= max) { return body; }
  var krok = Math.ceil(n / max);
  return body.filter(function (b, i) {
    return i % krok === 0 || b[2] === 1 || i === n - 1 || (i + 1 < n && body[i + 1][2] === 1);
  });
}

// Z rozjeté jízdy udělá hotový záznam (nebo null, když byla příliš krátká)
function dokonciJizdu() {
  var j = aktualniJizda;
  aktualniJizda = null;
  smaz("rozjetaJizda");
  if (!j || j.km < 0.05) { return null; }
  if (j.posledni) { j.body.push(j.posledni); }
  if (j.body.length < 2) { return null; }

  var celkemS = j.prvniCas && j.konec ? Math.max(0, (j.konec - j.prvniCas) / 1000) : 0;
  var dojezdPo = null;
  if (vybrana && stav) { dojezdPo = spocitejStav().dojezdCelkem; }

  return {
    id: String(j.zacatek),
    zacatek: j.prvniCas || j.zacatek,
    motorka: j.motorka,
    km: j.km,
    celkemS: celkemS,
    pohybS: j.pohybS,
    prumerKmh: j.pohybS > 0 ? j.km / (j.pohybS / 3600) : 0,
    maxKmh: j.maxKmh,
    dojezdPo: dojezdPo,
    simulace: j.simulace,
    body: ztencitBody(j.body, MAX_BODU_ULOZENI)
  };
}

// ---------- Formáty ----------
function formatDoba(sekundy) {
  var min = Math.round(sekundy / 60);
  if (min < 60) { return { hodnota: String(min), jednotka: "min" }; }
  var m = min % 60;
  return { hodnota: Math.floor(min / 60) + ":" + ("0" + m).slice(-2), jednotka: "h" };
}

function formatDobaText(sekundy) {
  var d = formatDoba(sekundy);
  return d.hodnota + " " + d.jednotka;
}

function formatDatum(ts) {
  var d = new Date(ts);
  return d.getDate() + ". " + (d.getMonth() + 1) + ". " + d.getFullYear() +
    " · " + ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
}

function pocetMezer(j) {
  return j.body.filter(function (b) { return b[2] === 1; }).length;
}

// ---------- Kreslení trasy (canvas) ----------
function kresliPozadi(ctx, w, h) {
  ctx.fillStyle = "#FBF7EE";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#E6D9BF";
  for (var x = 25; x < w; x += 50) {
    for (var y = 25; y < h; y += 50) {
      ctx.beginPath();
      ctx.arc(x, y, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// Vykreslí trasu do obdélníku (x, y, w, h). lw = tloušťka čáry.
function vykresliTrasuDoPlatna(ctx, body, x, y, w, h, lw) {
  if (!body || !body.length) { return; }
  var minLat = 90, maxLat = -90, minLon = 180, maxLon = -180;
  body.forEach(function (b) {
    if (b[0] < minLat) { minLat = b[0]; }
    if (b[0] > maxLat) { maxLat = b[0]; }
    if (b[1] < minLon) { minLon = b[1]; }
    if (b[1] > maxLon) { maxLon = b[1]; }
  });
  var k = Math.cos((minLat + maxLat) / 2 * Math.PI / 180);   // zkrácení délky podle zeměpisné šířky
  var sirka = (maxLon - minLon) * k;
  var vyska = maxLat - minLat;
  var meritko = Math.min(w / Math.max(sirka, 1e-7), h / Math.max(vyska, 1e-7));
  var ox = x + (w - sirka * meritko) / 2;
  var oy = y + (h - vyska * meritko) / 2;
  function px(b) { return ox + (b[1] - minLon) * k * meritko; }
  function py(b) { return oy + (maxLat - b[0]) * meritko; }

  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = "#A83A14";
  ctx.lineWidth = lw;

  // plná čára tam, kde je záznam v pořádku
  ctx.setLineDash([]);
  ctx.beginPath();
  body.forEach(function (b, i) {
    if (i === 0 || b[2] === 1) { ctx.moveTo(px(b), py(b)); } else { ctx.lineTo(px(b), py(b)); }
  });
  ctx.stroke();

  // čárkovaně tam, kde záznam chybí
  ctx.setLineDash([lw * 1.6, lw * 2]);
  ctx.strokeStyle = "#7E2A0D";
  ctx.lineWidth = lw * 0.7;
  ctx.beginPath();
  body.forEach(function (b, i) {
    if (i > 0 && b[2] === 1) {
      ctx.moveTo(px(body[i - 1]), py(body[i - 1]));
      ctx.lineTo(px(b), py(b));
    }
  });
  ctx.stroke();
  ctx.setLineDash([]);

  // start (indigo) a cíl (rez)
  var s = body[0];
  var c = body[body.length - 1];
  ctx.lineWidth = lw * 0.6;
  ctx.strokeStyle = "#FBF7EE";
  ctx.fillStyle = "#1B1E3A";
  ctx.beginPath();
  ctx.arc(px(s), py(s), lw * 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#A83A14";
  ctx.beginPath();
  ctx.arc(px(c), py(c), lw * 1.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#FBF7EE";
  ctx.beginPath();
  ctx.arc(px(c), py(c), lw * 0.6, 0, Math.PI * 2);
  ctx.fill();
}

function kresliJizduNaPlatno(platno, j) {
  var ctx = platno.getContext("2d");
  kresliPozadi(ctx, platno.width, platno.height);
  vykresliTrasuDoPlatna(ctx, j.body, 80, 80, platno.width - 160, platno.height - 160, 9);
}

// ---------- Obrázek ke sdílení (bez mapy) ----------
var DUNA_A = "M0 124 C 80 100, 170 96, 240 116 S 340 132, 374 108 L374 150 L0 150 Z";
var DUNA_B = "M0 140 C 100 124, 200 146, 290 132 S 350 128, 374 134 L374 150 L0 150 Z";

function vyrobObrazek(j) {
  var W = 1080, H = 1350;
  var platno = document.createElement("canvas");
  platno.width = W;
  platno.height = H;
  var ctx = platno.getContext("2d");
  var font = "Inter, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";

  ctx.fillStyle = "#F6EFE2";
  ctx.fillRect(0, 0, W, H);

  // hlavička s dunami
  var s = W / 374;
  ctx.fillStyle = "#F0E2C8";
  ctx.fillRect(0, 0, W, 150 * s);
  ctx.save();
  ctx.scale(s, s);
  ctx.fillStyle = "#A83A14";
  ctx.beginPath();
  ctx.arc(300, 44, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#E2C79C";
  ctx.fill(new Path2D(DUNA_A));
  ctx.fillStyle = "#D4A76A";
  ctx.fill(new Path2D(DUNA_B));
  ctx.restore();

  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#1B1E3A";
  ctx.font = "800 34px " + font;
  if ("letterSpacing" in ctx) { ctx.letterSpacing = "7px"; }
  ctx.fillText("MOTODOJEZD", 72, 120);
  if ("letterSpacing" in ctx) { ctx.letterSpacing = "0px"; }
  ctx.font = "800 62px " + font;
  ctx.fillText(j.motorka, 72, 232);
  ctx.fillStyle = "#4A4656";
  ctx.font = "600 36px " + font;
  ctx.fillText(formatDatum(j.zacatek).replace(" · ", "   "), 72, 292);

  // karta s trasou
  var kx = 60, ky = 340, kw = W - 120, kh = 640;
  ctx.save();
  ctx.beginPath();
  if (ctx.roundRect) { ctx.roundRect(kx, ky, kw, kh, 44); } else { ctx.rect(kx, ky, kw, kh); }
  ctx.clip();
  ctx.translate(kx, ky);
  kresliPozadi(ctx, kw, kh);
  vykresliTrasuDoPlatna(ctx, j.body, 90, 80, kw - 180, kh - 160, 11);
  ctx.restore();
  ctx.strokeStyle = "#E3D5B8";
  ctx.lineWidth = 3;
  ctx.beginPath();
  if (ctx.roundRect) { ctx.roundRect(kx, ky, kw, kh, 44); } else { ctx.rect(kx, ky, kw, kh); }
  ctx.stroke();

  // velké číslo
  ctx.fillStyle = "#A83A14";
  ctx.font = "800 190px " + font;
  var km = cs(j.km);
  ctx.fillText(km, 66, 1170);
  var sirkaKm = ctx.measureText(km).width;
  ctx.fillStyle = "#1B1E3A";
  ctx.font = "700 60px " + font;
  ctx.fillText("km", 66 + sirkaKm + 18, 1170);

  // tři údaje
  var doba = formatDoba(j.pohybS);
  var sloupce = [
    ["V POHYBU", doba.hodnota + " " + doba.jednotka],
    ["PRŮMĚR", Math.round(j.prumerKmh) + " km/h"],
    ["MAXIMUM", Math.round(j.maxKmh) + " km/h"]
  ];
  sloupce.forEach(function (sl, i) {
    var x = 72 + i * 340;
    ctx.fillStyle = "#5E5A66";
    ctx.font = "700 26px " + font;
    if ("letterSpacing" in ctx) { ctx.letterSpacing = "4px"; }
    ctx.fillText(sl[0], x, 1246);
    if ("letterSpacing" in ctx) { ctx.letterSpacing = "0px"; }
    ctx.fillStyle = "#1B1E3A";
    ctx.font = "800 54px " + font;
    ctx.fillText(sl[1], x, 1312);
  });
  return platno;
}

function nactiPismo() {
  if (!document.fonts || !document.fonts.load) { return Promise.resolve(); }
  return Promise.all([
    document.fonts.load("800 60px Inter"),
    document.fonts.load("700 30px Inter"),
    document.fonts.load("600 30px Inter")
  ]).catch(function () {});
}

function stahniSoubor(blob, nazev) {
  var url = URL.createObjectURL(blob);
  var a = document.createElement("a");
  a.href = url;
  a.download = nazev;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
}

function sdilejObrazek(j) {
  id("jizdaChyba").textContent = "";
  nactiPismo().then(function () {
    vyrobObrazek(j).toBlob(function (blob) {
      if (!blob) {
        id("jizdaChyba").textContent = "Obrázek se nepodařilo vytvořit.";
        return;
      }
      var d = new Date(j.zacatek);
      var nazev = "motodojezd-" + d.getFullYear() + ("0" + (d.getMonth() + 1)).slice(-2) + ("0" + d.getDate()).slice(-2) + ".png";
      var soubor = null;
      try { soubor = new File([blob], nazev, { type: "image/png" }); } catch (e) {}
      if (soubor && navigator.canShare && navigator.canShare({ files: [soubor] })) {
        navigator.share({ files: [soubor], title: "MotoDojezd" }).catch(function (chyba) {
          if (chyba && chyba.name === "AbortError") { return; }
          stahniSoubor(blob, nazev);
        });
      } else {
        stahniSoubor(blob, nazev);
      }
    }, "image/png");
  });
}

// ---------- Obrazovka výsledku a detailu ----------
function ukazJizdu(j, ulozena) {
  zobrazenaJizda = j;
  zobrazenaJeUlozena = ulozena;
  id("jizdaChyba").textContent = "";
  id("jizdaStitek").textContent = ulozena ? "Detail jízdy" : "Jízda hotová";
  id("jizdaKmHlavicka").textContent = cs(j.km);
  id("jizdaNadpis").textContent = ulozena ? "Tvoje trasa" : "Hotovo!";
  id("jizdaPopis").textContent = j.motorka + " · " + formatDatum(j.zacatek);
  kresliJizduNaPlatno(id("jizdaPlatno"), j);

  var doba = formatDoba(j.pohybS);
  id("jizdaPohyb").textContent = doba.hodnota;
  id("jizdaPohybJednotka").textContent = doba.jednotka;
  id("jizdaPrumer").textContent = Math.round(j.prumerKmh);
  id("jizdaMax").textContent = Math.round(j.maxKmh);

  var radky = ["Celkem na cestě: " + formatDobaText(j.celkemS) + "."];
  if (j.dojezdPo !== null && j.dojezdPo !== undefined && !ulozena) {
    radky.push("Dojezd po jízdě: asi " + Math.round(j.dojezdPo / 5) * 5 + " km.");
  }
  if (j.simulace) { radky.push("Simulovaná jízda (test doma)."); }
  if (pocetMezer(j) > 0) { radky.push("Čárkovaně je úsek, kde záznam chybí (slabý GPS signál nebo aplikace na pozadí)."); }
  id("jizdaPoznamka").textContent = radky.join(" ");

  id("jizdaUlozit").classList.toggle("skryte", ulozena);
  id("jizdaZpet").classList.toggle("skryte", !ulozena);
  id("jizdaSmazat").textContent = ulozena ? "Smazat tuto jízdu z historie" : "Zahodit bez uložení";
  ukazObrazovku("obrJizda");
}

function ulozBezpecne(klic, hodnota) {
  try { localStorage.setItem(klic, JSON.stringify(hodnota)); return true; } catch (e) { return false; }
}

id("jizdaUlozit").addEventListener("click", function () {
  var j = zobrazenaJizda;
  if (!j) { return; }
  var hist = nacti("historieJizd") || [];
  hist = hist.filter(function (h) { return h.id !== j.id; });
  hist.unshift(j);
  if (hist.length > MAX_JIZD) { hist = hist.slice(0, MAX_JIZD); }
  if (!ulozBezpecne("historieJizd", hist)) {
    id("jizdaChyba").textContent = "Nepodařilo se uložit, paměť prohlížeče je plná. Smaž starší jízdy v historii.";
    return;
  }
  smaz("cekajiciJizda");
  ukazHistorii("Jízda je uložená v historii.");
});

id("jizdaSdilet").addEventListener("click", function () {
  if (zobrazenaJizda) { sdilejObrazek(zobrazenaJizda); }
});

id("jizdaSmazat").addEventListener("click", function () {
  var j = zobrazenaJizda;
  if (!j) { return; }
  var otazka = zobrazenaJeUlozena ? "Smazat tuto jízdu z historie?" : "Zahodit jízdu bez uložení?";
  if (!window.confirm(otazka)) { return; }
  if (zobrazenaJeUlozena) {
    var hist = (nacti("historieJizd") || []).filter(function (h) { return h.id !== j.id; });
    ulozBezpecne("historieJizd", hist);
    ukazHistorii("Jízda smazána.");
  } else {
    smaz("cekajiciJizda");
    zobrazenaJizda = null;
    zobrazStav();
    ukazObrazovku("obrDojezd");
  }
});

id("jizdaZpet").addEventListener("click", function () { ukazHistorii(""); });

// ---------- Historie ----------
function aktualizujTlacitkoHistorie() {
  var hist = nacti("historieJizd") || [];
  id("historiePocet").textContent = hist.length ? "(" + hist.length + ")" : "";
}

function ukazHistorii(zprava) {
  var hist = nacti("historieJizd") || [];
  var seznam = id("historieSeznam");
  seznam.innerHTML = "";
  id("historiePocetHlavicka").textContent = hist.length;
  id("historieSlovo").textContent = hist.length === 1 ? "jízda" : (hist.length >= 2 && hist.length <= 4 ? "jízdy" : "jízd");
  id("historiePrazdna").classList.toggle("skryte", hist.length > 0);
  id("historieZprava").textContent = zprava || "";

  hist.forEach(function (j) {
    var li = document.createElement("li");
    li.className = "polozka jizda-polozka";

    var mini = document.createElement("canvas");
    mini.width = 192;
    mini.height = 192;
    mini.className = "jizda-mini";
    var ctx = mini.getContext("2d");
    kresliPozadi(ctx, 192, 192);
    vykresliTrasuDoPlatna(ctx, j.body, 26, 26, 140, 140, 6);

    var text = document.createElement("div");
    text.className = "jizda-text";
    var radek1 = document.createElement("div");
    radek1.className = "polozka-nazev";
    radek1.textContent = cs(j.km) + " km" + (j.simulace ? " · simulace" : "");
    var radek2 = document.createElement("div");
    radek2.className = "polozka-rok";
    radek2.textContent = formatDatum(j.zacatek);
    var radek3 = document.createElement("div");
    radek3.className = "polozka-rok";
    radek3.textContent = formatDobaText(j.pohybS) + " · Ø " + Math.round(j.prumerKmh) + " km/h";
    text.appendChild(radek1);
    text.appendChild(radek2);
    text.appendChild(radek3);

    li.appendChild(mini);
    li.appendChild(text);
    li.addEventListener("click", function () { ukazJizdu(j, true); });
    seznam.appendChild(li);
  });
  ukazObrazovku("obrHistorie");
}

id("tlacitkoHistorie").addEventListener("click", function () { ukazHistorii(""); });
id("historieZpet").addEventListener("click", function () {
  zobrazStav();
  ukazObrazovku("obrDojezd");
});

// Stop: dokončí jízdu a ukáže výsledek
id("tlacitkoStop").addEventListener("click", function () {
  zastavSledovani(false);
  var j = dokonciJizdu();
  if (j) {
    uloz("cekajiciJizda", j);
    ukazJizdu(j, false);
  } else {
    id("chybaJizda").textContent = "Jízda byla příliš krátká, nic se neukládá.";
  }
});

// Po zavření aplikace uprostřed jízdy se rozjetá jízda obnoví jako hotová k uložení
function obnovRozjetou() {
  var rozjeta = nacti("rozjetaJizda");
  if (!rozjeta || !rozjeta.body) { return; }
  aktualniJizda = rozjeta;
  var hotova = dokonciJizdu();
  if (hotova && !nacti("cekajiciJizda")) { uloz("cekajiciJizda", hotova); }
}

// =====================================================
// Ostatní tlačítka v profilu
// =====================================================
id("zmenMotorku").addEventListener("click", function () { otevriMotorku(true); });

// =====================================================
// Start aplikace: obnovení uloženého stavu
// =====================================================
vybrana = nacti("vybranaMotorka");

var ulozeny = nacti("stavNadrze");
if (vybrana && ulozeny && ulozeny.klic === klicMotorky(vybrana)) {
  stav = ulozeny.stav;
  id("tUjeto").value = stav ? cs(stav.ujetoKm) : "";
}

obnovRozjetou();
rozhodniObrazovku();
