import { useEffect, useRef, useState } from 'react';
import ResponsiveDialog from '../../components/ResponsiveDialog';
import { GlassButton } from '../../components/glass/Glass';
import { maxStudentDraws } from '../../domain/classroomRewards';

const counts = Array.from({ length: maxStudentDraws }, (_, index) => index + 1);
const clamp = (count: number) => Math.max(1, Math.min(maxStudentDraws, count));
const rowHeight = (wheel: HTMLElement) => wheel.clientHeight / 3;
const centeredCount = (wheel: HTMLElement) => clamp(Math.round(wheel.scrollTop / rowHeight(wheel)) + 1);

export function DrawCountDialog({ title, initialCount, canReset, onClose, onApply }: {
  title: string;
  initialCount: number;
  canReset: boolean;
  onClose: () => void;
  onApply: (count: number | null) => void;
}) {
  const wheelRef = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(initialCount);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const wheel = wheelRef.current;
      if (wheel) {
        wheel.scrollTop = (initialCount - 1) * rowHeight(wheel);
        wheel.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [initialCount]);

  function choose(wheel: HTMLElement, value: number) {
    const next = clamp(value);
    wheel.scrollTop = (next - 1) * rowHeight(wheel);
    setCount(next);
  }

  function apply() {
    onApply(wheelRef.current ? centeredCount(wheelRef.current) : count);
  }

  return <ResponsiveDialog title={title} onClose={onClose} footer={<>
    {canReset && <GlassButton onClick={() => onApply(null)}>恢复默认</GlassButton>}
    <GlassButton onClick={onClose}>取消</GlassButton>
    <GlassButton variant="primary" onClick={apply}>确定</GlassButton>
  </>}>
    <div className="qr-count-picker">
      <div className="qr-count-band" aria-hidden="true" />
      <div ref={wheelRef} className="qr-count-wheel" role="slider" tabIndex={0}
        aria-label="可抽次数" aria-orientation="vertical" aria-valuemin={1} aria-valuemax={maxStudentDraws}
        aria-valuenow={count} aria-valuetext={count + ' 次'}
        onScroll={event => setCount(centeredCount(event.currentTarget))}
        onKeyDown={event => {
          const wheel = event.currentTarget;
          const current = centeredCount(wheel);
          switch (event.key) {
            case 'ArrowUp': choose(wheel, current + 1); break;
            case 'ArrowDown': choose(wheel, current - 1); break;
            case 'Home': choose(wheel, 1); break;
            case 'End': choose(wheel, maxStudentDraws); break;
            case 'Enter': apply(); break;
            default: return;
          }
          event.preventDefault();
        }}>
        {counts.map(value => <div key={value} className="qr-count-value" data-current={value === count || undefined}
          aria-hidden="true" onClick={event => choose(event.currentTarget.parentElement!, value)}>{value} 次</div>)}
      </div>
    </div>
  </ResponsiveDialog>;
}
