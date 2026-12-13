/** Starlink shell tint from published inclination. Colors are display-only. */
export function shellColor(inclinationDeg: number): [number, number, number] {
  const shells: { inc: number; color: [number, number, number] }[] = [
    { inc: 43, color: [0.49, 0.42, 1] },
    { inc: 53.2, color: [1, 0.35, 0.72] },
    { inc: 70, color: [1, 0.72, 0.25] },
    { inc: 97.4, color: [0.35, 1, 0.78] },
  ];
  let best = shells[0];
  let distance = Infinity;
  for (const shell of shells) {
    const delta = Math.abs(inclinationDeg - shell.inc);
    if (delta < distance) {
      distance = delta;
      best = shell;
    }
  }
  if (distance > 3) return [0.82, 0.88, 1];
  return best.color;
}
