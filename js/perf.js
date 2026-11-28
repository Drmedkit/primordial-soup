// PRIMORDIAL SOUP — automatische kwaliteit
// Meet de frametijd en schaalt cosmetische effecten (gloed, marine snow) terug
// op zwakke apparaten, zodat een trage Chromebook soepel blijft i.p.v. te haperen.

export const PERF = { level: 2 }; // 2 = hoog, 1 = midden, 0 = laag

let ema = 1 / 60;     // exponentieel gemiddelde van de frametijd
let grace = 0;        // rust na een wijziging (voorkomt pendelen)
let stabiel = 0;      // hoe lang het al vlot loopt (voor opschalen)

export function meetFrame(dt) {
  const fr = Math.min(dt, 0.1);          // tab-switch-uitschieters negeren
  ema = ema * 0.9 + fr * 0.1;
  grace += dt;
  if (grace < 1.5) return;               // even laten settelen na elke wijziging

  if (ema > 1 / 40 && PERF.level > 0) {  // < ~40 fps → terugschakelen
    PERF.level--; grace = 0; stabiel = 0; pasBlurAan();
  } else if (ema < 1 / 57 && PERF.level < 2) { // ruim 57 fps → langzaam opschalen
    stabiel += dt;
    if (stabiel > 6) { PERF.level++; grace = 0; stabiel = 0; pasBlurAan(); }
  } else {
    stabiel = 0;
  }
}

// op de laagste tier: zware GPU-blur (backdrop-filter) uitzetten — scheelt veel
// op zwakke Chromebook-GPU's, want de HUD-blur hercomposit elke frame boven het canvas
function pasBlurAan() {
  if (typeof document !== 'undefined') document.body.classList.toggle('perf-laag', PERF.level === 0);
}

export function glowAan() { return PERF.level >= 1; }
export function snowFactor() { return PERF.level === 2 ? 1 : PERF.level === 1 ? 0.5 : 0.2; }
