"use client";

import { useEffect, useRef, useState } from "react";
import type { Dictionary } from "@/lib/i18n";

const ICONS: Record<string, React.ReactNode> = {
  mountain: (
    <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="20" cy="18" r="4" />
      <path d="M6 50 L24 26 L34 38 L42 30 L58 50 Z" />
      <path d="M16 40 q4 -4 8 0 q4 4 8 0" />
    </svg>
  ),
  tub: (
    <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M44 22 v-6 a4 4 0 0 0 -8 0 v6" />
      <circle cx="40" cy="22" r="2.2" fill="currentColor" />
      <path d="M6 30 h52 v6 a8 8 0 0 1 -8 8 H14 a8 8 0 0 1 -8 -8 z" />
      <path d="M14 44 v6 M50 44 v6" />
    </svg>
  ),
  shower: (
    <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 18 h36 q4 0 4 4 v4 H10 v-4 q0 -4 4 -4 z" />
      <path d="M32 8 v10" />
      <path d="M18 34 v6 M26 34 v6 M32 36 v6 M38 34 v6 M46 34 v6" />
      <path d="M22 46 v4 M30 48 v4 M38 46 v4 M44 48 v4" />
    </svg>
  ),
  safe: (
    <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <rect x="8" y="12" width="48" height="40" rx="2" />
      <circle cx="32" cy="32" r="10" />
      <path d="M27 32 l4 4 l6 -8" />
      <path d="M14 18 v4 M14 42 v4 M50 18 v4 M50 42 v4" />
    </svg>
  ),
  deck: (
    // Silla lounge de terraza (Phosphor "armchair", peso thin) — el deck privado.
    <svg viewBox="0 0 256 256" fill="currentColor" className="w-full h-full">
      <path d="M212,92.23V72a36,36,0,0,0-36-36H80A36,36,0,0,0,44,72V92.23a36,36,0,0,0,0,71.55V200a12,12,0,0,0,12,12H200a12,12,0,0,0,12-12V163.78a36,36,0,0,0,0-71.55ZM80,44h96a28,28,0,0,1,28,28V92.23A36,36,0,0,0,172,128v4H84v-4A36,36,0,0,0,52,92.23V72A28,28,0,0,1,80,44ZM208.3,156H208a4,4,0,0,0-4,4v40a4,4,0,0,1-4,4H56a4,4,0,0,1-4-4V160h0a4,4,0,0,0-4-4h-.3A28,28,0,1,1,76,128v40a4,4,0,0,0,8,0V140h88v28a4,4,0,0,0,8,0V128a28,28,0,1,1,28.3,28Z" />
    </svg>
  ),
  net: (
    <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <rect x="8" y="8" width="48" height="48" />
      <path d="M8 22 L56 22 M8 36 L56 36 M8 50 L56 50" />
      <path d="M22 8 L22 56 M36 8 L36 56 M50 8 L50 56" />
      <circle cx="44" cy="44" r="4" fill="currentColor" />
    </svg>
  ),
  towels: (
    <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <rect x="12" y="14" width="40" height="36" rx="2" />
      <path d="M20 14 v36 M28 14 v36 M36 14 v36 M44 14 v36" />
      <path d="M12 22 h40 M12 42 h40" />
    </svg>
  ),
  minibar: (
    <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <rect x="16" y="6" width="32" height="52" rx="2" />
      <path d="M16 26 h32" />
      <path d="M22 16 v4 M22 36 v8" />
    </svg>
  ),
  sandals: (
    // Calzado casual (Phosphor "sneaker", peso thin) — alpargatas de cortesía.
    <svg viewBox="0 0 256 256" fill="currentColor" className="w-full h-full">
      <path d="M227.38,132.91l-60.72-20.24A28,28,0,0,1,150,97.53L126.69,43.12a12,12,0,0,0-15.07-6.4L35.9,64.25A12,12,0,0,0,28,75.53V192a12,12,0,0,0,12,12H240a12,12,0,0,0,12-12V167.06A36,36,0,0,0,227.38,132.91ZM38.63,71.77l75.72-27.53a3.84,3.84,0,0,1,1.37-.24,4,4,0,0,1,3.63,2.32L128.17,67l-25.54,9.29A4,4,0,0,0,104,84a4.12,4.12,0,0,0,1.37-.24l25.95-9.44,7.89,18.44-20.58,7.48A4,4,0,0,0,120,108a4.12,4.12,0,0,0,1.37-.24l21-7.64.25.6a36.11,36.11,0,0,0,13.52,15.7l-21.5,7.82A4,4,0,0,0,136,132a4.12,4.12,0,0,0,1.37-.24l29.3-10.66,58.18,19.4a28,28,0,0,1,19,23.5H36V75.53A4,4,0,0,1,38.63,71.77ZM240,196H40a4,4,0,0,1-4-4V172H244v20A4,4,0,0,1,240,196Z" />
    </svg>
  ),
  hanger: (
    <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M32 18 a4 4 0 1 1 4 -4" />
      <path d="M32 18 L8 44 h48 z" />
    </svg>
  ),
};

function AmenidadItem({
  label,
  icon,
  delay,
}: {
  label: string;
  icon: string;
  delay: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setShown(true);
          obs.disconnect();
        }
      },
      { threshold: 0.35, rootMargin: "0px 0px -60px 0px" }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={`stagger-item flex flex-col items-center text-center ${
        shown ? "is-shown" : ""
      }`}
      style={{ ["--stagger-delay" as string]: `${delay}ms` }}
    >
      <div className="text-forest-dark mb-3 w-14 h-14 md:w-16 md:h-16">
        {ICONS[icon]}
      </div>
      <p
        className="text-sm md:text-base text-forest-dark/85"
        style={{ fontFamily: "var(--font-gotham), sans-serif" }}
      >
        {label}
      </p>
    </div>
  );
}

export function Amenidades({ m }: { m: Dictionary }) {
  const t = m.alojamiento.amenidades;

  return (
    <section className="bg-[#dde3e0] py-20 md:py-28">
      <div className="container-wide">
        <h2
          className="text-center text-3xl md:text-5xl text-forest-dark font-normal mb-14 md:mb-20"
          style={{ fontFamily: "var(--font-serif), serif" }}
        >
          {t.title}
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-y-12 gap-x-6 max-w-5xl mx-auto">
          {t.items.map((item, i) => (
            <AmenidadItem
              key={item.label}
              label={item.label}
              icon={item.icon}
              delay={i * 130}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
