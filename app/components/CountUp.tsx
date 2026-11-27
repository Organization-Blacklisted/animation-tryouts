"use client";

import { useEffect, useRef } from "react";

interface CountUpProps {
  to: number;
  /** Decimal places to show. */
  decimals?: number;
  prefix?: string;
  suffix?: string;
  /** ms */
  duration?: number;
  /** ms before the count starts */
  delay?: number;
}

function format(value: number, decimals: number) {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/**
 * Counts from 0 to `to` on mount. The server-rendered text is already the
 * final value, so it reads correctly without JS or with reduced motion.
 */
export default function CountUp({
  to,
  decimals = 0,
  prefix = "",
  suffix = "",
  duration = 1800,
  delay = 900,
}: CountUpProps) {
  const ref = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let raf = 0;
    let start = 0;
    const write = (v: number) => {
      el.textContent = `${prefix}${format(v, decimals)}${suffix}`;
    };
    write(0);

    const step = (now: number) => {
      if (!start) start = now;
      const t = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - t, 4); // easeOutQuart
      write(to * eased);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    const timer = window.setTimeout(() => {
      raf = requestAnimationFrame(step);
    }, delay);

    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
  }, [to, decimals, prefix, suffix, duration, delay]);

  return (
    <span ref={ref}>
      {prefix}
      {format(to, decimals)}
      {suffix}
    </span>
  );
}
