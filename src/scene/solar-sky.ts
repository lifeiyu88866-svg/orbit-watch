import { PerspectiveCamera, Quaternion, Vector3 } from 'three';

// Decorative directions, not a catalogue. Jitter a Fibonacci sphere so
// the spacing stays even at the poles without tracing visible spirals.
export function makeSolarSky(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  let seed = 1977;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32;
  const count = 9200;
  const stars = Array.from({ length: count }, (_, i) => {
    const y = (2 * i + 1) / count - 1;
    const r = Math.sqrt(1 - y * y);
    const a = i * Math.PI * (3 - Math.sqrt(5));
    const direction = new Vector3(r * Math.cos(a), y, r * Math.sin(a))
      .addScaledVector(new Vector3(random() - .5, random() - .5, random() - .5), .025);
    const tint = random();
    return { direction, light: random() ** 5,
      color: tint < .16 ? '#ffdbaf' : tint < .54 ? '#a6caff' : '#e4efff' };
  });
  const last = new Quaternion();
  const point = new Vector3();
  let drawn = false;
  return (camera: PerspectiveCamera, model: HTMLCanvasElement, dpr: number) => {
    const { width, height } = model;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    } else if (drawn && Math.abs(last.dot(camera.quaternion)) > 1 - 1e-12) return;
    drawn = true;
    last.copy(camera.quaternion);
    const inverse = last.clone().invert();
    const focal = height * camera.projectionMatrix.elements[5] / 2;
    const scale = Math.min(dpr, height / 380);
    ctx.clearRect(0, 0, width, height);
    for (const star of stars) {
      // Rotation only. Dolly zoom and simulation time never move the sky.
      point.copy(star.direction).applyQuaternion(inverse);
      if (point.z >= 0) continue;
      const x = width / 2 - focal * point.x / point.z;
      const y = height / 2 + focal * point.y / point.z;
      if (x < -12 || x > width + 12 || y < -12 || y > height + 12) continue;
      const radius = scale * (.56 + .82 * star.light);
      ctx.fillStyle = star.color;
      ctx.globalAlpha = .34 + .6 * star.light;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
      if (star.light > .88) {
        const halo = ctx.createRadialGradient(x, y, 0, x, y, 5 * radius);
        halo.addColorStop(0, star.color + '52');
        halo.addColorStop(1, star.color + '00');
        ctx.fillStyle = halo;
        ctx.fillRect(x - 5 * radius, y - 5 * radius, 10 * radius, 10 * radius);
      }
    }
  };
}
