// Databáze motorek (modul 1)
// nadrz_l = celkový objem nádrže v litrech
// rezerva_l = objem rezervy v litrech
// spotreba_l100km = spotřeba v litrech na 100 km (horní hranice rozmezí)
// zdroj = odkud údaj pochází (DOPLNIT před odevzdáním práce)
// foto = cesta k fotce ve složce fotky (když soubor neexistuje, fotka se prostě nezobrazí)

const MOTORKY = [
  { vyrobce: "BMW",    model: "F 650 Funduro", rok: 1997, nadrz_l: 17.5, rezerva_l: 2.5, spotreba_l100km: 5.0, zdroj: "doplnit", foto: "fotky/bmw-f650-funduro.jpg" },
  { vyrobce: "Ducati", model: "Monster 900",   rok: 1998, nadrz_l: 16,   rezerva_l: 3.5, spotreba_l100km: 6.5, zdroj: "doplnit", foto: "fotky/ducati-monster-900.jpg" },
  { vyrobce: "Honda",  model: "FX 650 Vigor",  rok: 1998, nadrz_l: 12,   rezerva_l: 2.5, spotreba_l100km: 5.5, zdroj: "doplnit", foto: "fotky/honda-fx650-vigor.jpg" },
  { vyrobce: "Honda",  model: "125 Varadero",  rok: 2005, nadrz_l: 16.8, rezerva_l: 2,   spotreba_l100km: 3.5, zdroj: "doplnit", foto: "fotky/honda-125-varadero.jpg" },
  { vyrobce: "Yamaha", model: "TDM 850",       rok: 1996, nadrz_l: 20,   rezerva_l: 3.2, spotreba_l100km: 6.5, zdroj: "doplnit", foto: "fotky/yamaha-tdm-850.jpg" }
];
