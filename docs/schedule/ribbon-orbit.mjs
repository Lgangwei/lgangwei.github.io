const TAU = Math.PI * 2;
const SEGMENTS = 144;
const FILAMENTS = 31;
const angles = Array.from({ length: SEGMENTS + 1 }, (_, index) => index / SEGMENTS * TAU);
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

export function createOrbit(canvas) {
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return { setTime() {}, setPointer() {}, setMotion() {}, dispose() {} };

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const coordinates = Array.from({ length: FILAMENTS }, () => new Float32Array((SEGMENTS + 1) * 2));
  let width = 0;
  let height = 0;
  let scale = 1;
  let progress = 0;
  let target = 0;
  let day = 0;
  let dayTarget = 0;
  let pointerX = 0;
  let pointerY = 0;
  let targetX = 0;
  let targetY = 0;
  let intersecting = true;
  let frameId = 0;
  let previous = 0;
  let elapsed = 0;
  let enabled = true;
  const animated = () => enabled && !motion.matches;

  function paint(time) {
    const spacious = width > 605 && width / height > 1.22;
    const x = width * (spacious ? .64 : .5);
    const y = height * .48;
    const size = Math.min(width * (spacious ? .287 : .417), height * .455);
    const tilt = -.29 + progress * .68 + Math.sin(day * 1.77) * .16 + pointerX * .105;
    const yaw = -.33 + pointerY * .21 + Math.cos(progress * TAU) * .23;
    const twist = time * .26 + progress * 2.7 + day * .49;
    const c = Math.cos(tilt);
    const s = Math.sin(tilt);
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const dim = Math.min(1, width / 400);

    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const atmosphere = ctx.createRadialGradient(x, y, 0, x, y, size * 1.48);
    atmosphere.addColorStop(0, 'rgba(99, 83, 235, .085)');
    atmosphere.addColorStop(.58, 'rgba(53, 88, 255, .065)');
    atmosphere.addColorStop(1, 'rgba(24, 24, 80, 0)');
    ctx.fillStyle = atmosphere;
    ctx.fillRect(0, 0, width, height);

    for (let index = 0; index <= SEGMENTS; index++) {
      const angle = angles[index];
      const u = angle + progress * .2;
      const cos = Math.cos(u);
      const sin = Math.sin(u);
      const bend = 1 + Math.cos(3 * u - twist * .64) * .155;
      const outerX = bend * cos + .07 * Math.cos(2 * u + .8);
      const outerY = bend * sin * .72;
      const z = .19 * Math.sin(2 * u + twist) + .065 * Math.cos(3 * u);
      const fan = 2 * u + twist;
      const band = (.32 + .09 * Math.sin(u + .5)) * Math.cos(fan);
      const depth = .45 * Math.sin(fan);

      for (let filament = 0; filament < FILAMENTS; filament++) {
        const across = 2 * filament / (FILAMENTS - 1) - 1;
        const lift = z + across * depth + .065 * across * across;
        const localX = outerX + across * band * cos;
        const localY = outerY + across * band * sin * .8;
        const turnedX = localX * cy + lift * sy;
        const turnedZ = lift * cy - localX * sy;
        const perspective = 3.6 / (3.6 - turnedZ);
        const path = coordinates[filament];
        path[index * 2] = x + (turnedX * c - localY * s) * perspective * size;
        path[index * 2 + 1] = y + (turnedX * s + localY * c) * perspective * size;
      }
    }

    function stroke(path, from = 0, count = SEGMENTS) {
      const initial = from % SEGMENTS * 2;
      ctx.beginPath();
      ctx.moveTo(path[initial], path[initial + 1]);
      for (let offset = 1; offset <= count; offset++) {
        const index = (from + offset) % SEGMENTS * 2;
        ctx.lineTo(path[index], path[index + 1]);
      }
      ctx.stroke();
    }

    const color = ctx.createLinearGradient(x - size * 1.05, y + size * .48, x + size * 1.1, y - size * .62);
    color.addColorStop(0, `hsl(${234 + progress * 24} 92% 64%)`);
    color.addColorStop(.31, `hsl(${257 + progress * 24} 100% 78%)`);
    color.addColorStop(.51, '#e0d8ff');
    color.addColorStop(.72, `hsl(${193 + progress * 28} 93% 75%)`);
    color.addColorStop(1, `hsl(${147 + progress * 50} 81% 68%)`);

    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const filament of [0, 9, 20, 30]) {
      ctx.globalAlpha = .052;
      ctx.lineWidth = 12 * dim;
      stroke(coordinates[filament]);
    }
    for (let filament = 0; filament < FILAMENTS; filament++) {
      const edge = Math.abs(2 * filament / (FILAMENTS - 1) - 1);
      ctx.globalAlpha = .13 + .25 * edge ** 4;
      ctx.lineWidth = (.74 + edge ** 4 * .47) * dim;
      stroke(coordinates[filament]);
    }

    const glint = coordinates[9];
    const end = Math.round((.045 + progress * .88 + Math.sin(time * .46) * .006) * SEGMENTS);
    for (let trail = 0; trail < 6; trail++) {
      ctx.globalAlpha = .09 + trail * .082;
      ctx.lineWidth = (1.5 + trail * .2) * dim;
      stroke(glint, end - 18 + trail * 3 + SEGMENTS, 3);
    }
    const point = end % SEGMENTS * 2;
    const px = glint[point];
    const py = glint[point + 1];
    const bloom = ctx.createRadialGradient(px, py, 0, px, py, 15 * dim);
    bloom.addColorStop(0, 'rgba(236, 249, 255, .75)');
    bloom.addColorStop(.26, 'rgba(176, 197, 255, .3)');
    bloom.addColorStop(1, 'rgba(147, 162, 255, 0)');
    ctx.globalAlpha = 1;
    ctx.fillStyle = bloom;
    ctx.fillRect(px - 15 * dim, py - 15 * dim, 30 * dim, 30 * dim);
    ctx.fillStyle = '#edf1ff';
    ctx.beginPath();
    ctx.arc(px, py, 2.15 * dim, 0, TAU);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }

  function queue() {
    if (!frameId && width > 0 && height > 0 && intersecting && !document.hidden) {
      frameId = requestAnimationFrame(tick);
    }
  }

  function tick(now) {
    frameId = 0;
    if (!intersecting || document.hidden) {
      previous = 0;
      return;
    }
    const dt = previous ? Math.min(now - previous, 33) : 16;
    previous = now;
    const moving = animated();
    const ease = moving ? 1 - Math.exp(-dt / 80) : 1;
    progress += (target - progress) * ease;
    day += (dayTarget - day) * ease;
    pointerX += ((moving ? targetX : 0) - pointerX) * ease;
    pointerY += ((moving ? targetY : 0) - pointerY) * ease;
    if (moving) elapsed += dt / 1000;
    paint(elapsed);
    if (moving) queue();
  }

  const resize = new ResizeObserver(([entry]) => {
    width = entry.contentRect.width;
    height = entry.contentRect.height;
    scale = Math.min(devicePixelRatio || 1, 1.65);
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    queue();
  });
  const intersection = new IntersectionObserver(([entry]) => {
    intersecting = entry.isIntersecting;
    if (!intersecting) previous = 0;
    queue();
  });
  resize.observe(canvas);
  intersection.observe(canvas);
  document.addEventListener('visibilitychange', queue);
  motion.addEventListener('change', queue);

  return {
    setTime(value, index) {
      target = clamp(value, 0, 1);
      dayTarget = index;
      queue();
    },
    setPointer(x, y) {
      targetX = clamp(x, -1, 1);
      targetY = clamp(y, -1, 1);
      if (animated()) queue();
    },
    setMotion(value) {
      if (enabled === value) return;
      enabled = value;
      queue();
    },
    dispose() {
      cancelAnimationFrame(frameId);
      resize.disconnect();
      intersection.disconnect();
      document.removeEventListener('visibilitychange', queue);
      motion.removeEventListener('change', queue);
    },
  };
}
