// PRIMORDIAL SOUP — dag/nacht-cyclus
// Eén globale klok. Het zonlicht in een patch = de daglicht-piek × dayFactor.
// Diepe patches hebben piek 0 → altijd nacht (geen speciale code nodig).

const DAG_LENGTE = 80; // seconden per volledige dag (dag + nacht)

let klok = DAG_LENGTE * 0.35; // begin in de ochtend: meteen daglicht, daarna de cyclus in

export function tikDag(dt) { klok = (klok + dt) % DAG_LENGTE; }

// 0 = middernacht, 1 = middag. Zachte sinuscurve met een korte donkere nacht.
export function dayFactor() {
  const fase = klok / DAG_LENGTE;           // 0..1
  const s = Math.sin(fase * Math.PI * 2 - Math.PI / 2) * 0.5 + 0.5; // 0..1, piek halverwege
  return Math.min(1, Math.max(0, s * 1.15 - 0.075)); // iets langere/diepere nacht, vol overdag
}

// Tekst + symbool voor de HUD
export function dagFase() {
  const f = dayFactor();
  if (f > 0.75) return { naam: 'Midday', sym: '☀' };
  if (f > 0.35) return klokStijgt() ? { naam: 'Morning', sym: '🌤' } : { naam: 'Evening', sym: '🌇' };
  if (f > 0.08) return klokStijgt() ? { naam: 'Dawn', sym: '🌅' } : { naam: 'Dusk', sym: '🌆' };
  return { naam: 'Night', sym: '🌙' };
}

function klokStijgt() {
  const fase = klok / DAG_LENGTE;
  return fase < 0.5; // eerste helft = opkomend
}
