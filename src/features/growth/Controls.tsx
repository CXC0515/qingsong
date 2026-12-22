import { useEffect, useRef, type ReactNode, type SelectHTMLAttributes } from 'react';
import { ChevronDown } from 'lucide-react';
import { GlassSegments } from '../../components/glass/Glass';
import { mountGlass } from '../../components/glass/runtime/liquid-glass.js';
import { mountGlassC } from '../../components/glass/glass-c.mjs';
import spring from '../../../docs/assets/growth/spring.png';

export function GrowthSelect(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className="gro-select">
      <select {...props} />
      <ChevronDown size={16} aria-hidden="true" />
    </span>
  );
}
export function ClassroomViews({ forest, change }: { forest: boolean; change: () => void }) {
  const current = forest ? 'forest' : 'seats';
  return (
    <GlassSegments<string>
      value={current}
      density="compact"
      label="班级视图"
      options={[
        { value: 'seats', label: '座位图' },
        { value: 'forest', label: '班级松林' },
      ]}
      onChange={(value) => {
        if (value !== current) change();
      }}
    />
  );
}

// Sample the actual visible strip of the local meadow, including horizontal scrolling.
export function MeadowToolbar({ children }: { children: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current!,
      scroll = el.parentElement!.querySelector<HTMLElement>('.gro-scroll')!,
      field = scroll.querySelector<HTMLElement>('.gro-field')!;
    const img = new Image(),
      canvas = document.createElement('canvas');
    canvas.width = 96;
    canvas.height = 16;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let api: ReturnType<typeof mountGlassC> | undefined,
      frame = 0;
    const sample = () => {
      frame = 0;
      if (!ctx || !img.naturalWidth || !field.clientWidth || !el.clientWidth) return;
      const a = field.getBoundingClientRect(),
        b = el.getBoundingClientRect();
      const sx = img.naturalWidth / a.width,
        sy = img.naturalHeight / a.height;
      ctx.drawImage(img, (b.left - a.left) * sx, (b.top - a.top) * sy, b.width * sx, b.height * sy, 0, 0, 96, 16);
      const pixels = ctx.getImageData(0, 0, 96, 16).data;
      if (api) api.update(pixels);
      else api = mountGlassC(mountGlass, el, pixels, !!(window as Window & { chrome?: unknown }).chrome);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(sample);
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(el);
    observer.observe(field);
    observer.observe(scroll);
    scroll.addEventListener('scroll', schedule, { passive: true });
    img.onload = schedule;
    img.src = spring;
    return () => {
      img.onload = null;
      observer.disconnect();
      scroll.removeEventListener('scroll', schedule);
      cancelAnimationFrame(frame);
      api?.destroy();
    };
  }, []);
  return (
    <div ref={host} className="gro-float lg-surface">
      <div className="lg-content">{children}</div>
    </div>
  );
}
