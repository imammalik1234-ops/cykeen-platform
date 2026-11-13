import { useEffect, useRef } from 'react';

export function AnimatedNumber({ value, suffix = '' }: { value: number; suffix?: string }) {
  const element = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (
      !element.current ||
      !window.requestAnimationFrame ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    )
      return;
    const start = performance.now();
    let frame = 0;
    function update(now: number) {
      const progress = Math.min((now - start) / 500, 1);
      if (element.current)
        element.current.textContent = Number.isInteger(value)
          ? String(Math.round(value * (1 - (1 - progress) ** 3)))
          : (value * (1 - (1 - progress) ** 3)).toFixed(1);
      if (progress < 1) frame = requestAnimationFrame(update);
    }
    frame = requestAnimationFrame(update);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return (
    <span aria-label={`${value}${suffix}`}>
      <span ref={element} aria-hidden="true">
        {value}
      </span>
      {suffix}
    </span>
  );
}
