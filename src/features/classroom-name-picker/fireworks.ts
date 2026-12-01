type Particle = {
  x: number; y: number; vx: number; vy: number; drag: number; gravity: number;
  life: number; born: number; color: string; size: number; phase: number; trail: number;
};

const types = ['peony', 'ring', 'double', 'willow', 'palm', 'chrysanthemum'] as const;
export type FireworkType = typeof types[number];

export function launchFireworks(canvas: HTMLCanvasElement, pop: (type: FireworkType) => void) {
 let fireworksFrame = 0;
 const context = canvas.getContext('2d');
 if (!context) return;
 const width = canvas.clientWidth, height = canvas.clientHeight;
 if (!width || !height || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
 const ratio = Math.min(devicePixelRatio || 1, 2);
 function stopFireworks() {
  cancelAnimationFrame(fireworksFrame);
  canvas.removeAttribute('data-active');
  context!.clearRect(0, 0, width, height);
 }
 canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
 context!.setTransform(ratio, 0, 0, ratio, 0, 0);
 canvas.dataset.active = 'true';
 const colors = ['#e5484d', '#30a46c', '#3e63dd', '#ab4aba', '#f76b15', '#d6409f'];
 const offset = Math.floor(Math.random() * types.length), particles: Particle[] = [], sprites = new Map<string, HTMLCanvasElement>();
 const radius = Math.min(width * .25, height * .38, 340), started = performance.now();
 const shells = Array.from({ length:7 }, (_, index) => ({
  x:width * (.12 + (index % 4) * .25 + Math.random() * .06),
  y:height * (.2 + Math.random() * .38), launch:index * 170,
  flight:460 + Math.random() * 75, exploded:false,
  type:types[(index + offset) % types.length], color:colors[index % colors.length]
 }));
 function sprite(color: string) {
  if (sprites.has(color)) return sprites.get(color);
  const image = document.createElement('canvas'); image.width = image.height = 32;
  const brush = image.getContext('2d'); if (!brush) return null;
  const glow = brush.createRadialGradient(16, 16, 0, 16, 16, 16);
  glow.addColorStop(0, color); glow.addColorStop(.18, color); glow.addColorStop(1, color + '00');
  brush.fillStyle = glow; brush.fillRect(0, 0, 32, 32); sprites.set(color, image); return image;
 }
 function explode(shell: typeof shells[number], now: number) {
  shell.exploded = true;
  pop(shell.type);
  const count = shell.type === 'palm' ? 100 : 160;
  for (let index = 0; index < count; index++) {
   let angle = index / count * Math.PI * 2 + (Math.random() - .5) * .035, reach = radius * Math.sqrt(Math.random());
   let drag = 1.5, gravity = 65, life = 1450 + Math.random() * 650, color = shell.color;
   if (shell.type === 'ring') reach = radius * (.88 + Math.random() * .06);
   if (shell.type === 'double') { reach = radius * (index % 2 ? .94 : .48); color = colors[(index % 2 + 1) % colors.length]; }
   if (shell.type === 'willow') { reach = radius * (.65 + Math.random() * .35); drag = 2; gravity = 135; life += 350; }
   if (shell.type === 'palm') { angle = (index % 7) / 7 * Math.PI * 2 + (Math.random() - .5) * .08; reach = radius * (.55 + Math.random() * .45); gravity = 100; }
   if (shell.type === 'chrysanthemum') { reach = radius * (.82 + Math.random() * .18); drag = 1.05; color = colors[index % colors.length]; }
   const velocity = reach * drag / (1 - Math.exp(-drag * .95));
   particles.push({ x:shell.x, y:shell.y, vx:Math.cos(angle) * velocity, vy:Math.sin(angle) * velocity,
    drag, gravity, life, born:now, color, size:.7 + Math.random() * .65, phase:Math.random() * 6.28,
    trail:shell.type === 'willow' || shell.type === 'palm' ? .095 : .022 });
  }
  if (shell.type !== 'ring' && shell.type !== 'palm') {
   for (let index = 0; index < 34; index++) {
    const angle = index / 34 * Math.PI * 2, reach = radius * (.18 + Math.random() * .16), drag = 1.35;
    const velocity = reach * drag / (1 - Math.exp(-drag * .75));
    particles.push({ x:shell.x, y:shell.y, vx:Math.cos(angle) * velocity, vy:Math.sin(angle) * velocity,
     drag, gravity:38, life:850 + Math.random() * 400, born:now, color:index % 3 ? shell.color : colors[(colors.indexOf(shell.color) + 2) % colors.length], size:.65 + Math.random() * .4, phase:Math.random() * 6.28, trail:.018 });
   }
  }
 }
 function position(particle: Particle, seconds: number) {
  const distance = (1 - Math.exp(-particle.drag * seconds)) / particle.drag;
  return [particle.x + particle.vx * distance, particle.y + particle.vy * distance + particle.gravity * seconds * seconds];
 }
 let last = started;
 function frame(now: number) {
  fireworksFrame = 0;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { stopFireworks(); return; }
  const elapsed = now - started, delta = Math.max(0, now - last); last = now;
  // 仅淡出旧像素的透明度，不再反复铺设会遮住页面的浅色底。
  context!.globalCompositeOperation = 'destination-out'; context!.globalAlpha = 1;
  context!.fillStyle = `rgba(0,0,0,${1 - Math.exp(-delta / 23)})`; context!.fillRect(0, 0, width, height);
  context!.globalCompositeOperation = 'source-over';
  for (const shell of shells) {
   const flight = (elapsed - shell.launch) / shell.flight;
   if (flight < 0 || shell.exploded) continue;
   if (flight >= 1) { explode(shell, now); continue; }
   const y = height + 12 + (shell.y - height - 12) * (1 - Math.pow(1 - flight, 1.6));
   context!.strokeStyle = shell.color; context!.lineWidth = 2; context!.globalAlpha = .8;
   context!.beginPath(); context!.moveTo(shell.x, Math.min(height, y + 55)); context!.lineTo(shell.x, y); context!.stroke();
   const image = sprite(shell.color); if (image) context!.drawImage(image, shell.x - 10, y - 10, 20, 20);
  }
  for (let index = particles.length - 1; index >= 0; index--) {
   const particle = particles[index], age = now - particle.born;
   if (age >= particle.life) { particles.splice(index, 1); continue; }
   const seconds = age / 1000, alpha = Math.pow(1 - age / particle.life, .7);
   const [x, y] = position(particle, seconds), [tailX, tailY] = position(particle, Math.max(0, seconds - particle.trail));
   context!.globalAlpha = alpha * .65; context!.strokeStyle = particle.color; context!.lineWidth = particle.size * .7;
   context!.beginPath(); context!.moveTo(tailX, tailY); context!.lineTo(x, y); context!.stroke();
   context!.globalAlpha = alpha; const image = sprite(particle.color), size = particle.size * 6;
   if (image) context!.drawImage(image, x - size / 2, y - size / 2, size, size);
   context!.fillStyle = particle.color; context!.globalAlpha = alpha * .72;
   context!.beginPath(); context!.arc(x, y, particle.size * .42, 0, Math.PI * 2); context!.fill();
   if (index % 3 === 0 && seconds > .08) {
    for (let spark = 1; spark <= 3; spark++) {
     const lag = spark * .045, [sx, sy] = position(particle, Math.max(0, seconds - lag));
     context!.globalAlpha = alpha * (1 - spark / 4) * .65; context!.fillStyle = particle.color;
     context!.beginPath(); context!.arc(sx + Math.sin(particle.phase + spark) * 3, sy + lag * lag * 65, .65, 0, Math.PI * 2); context!.fill();
    }
   }
  }
  context!.globalAlpha = 1;
  if (elapsed < 4200 && (shells.some(shell => !shell.exploded) || particles.length)) fireworksFrame = requestAnimationFrame(frame);
  else stopFireworks();
 }
 fireworksFrame = requestAnimationFrame(frame);
 return stopFireworks;
}
