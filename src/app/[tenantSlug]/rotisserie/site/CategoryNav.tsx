"use client";

import { useEffect, useRef, useState } from "react";

export interface CategoryNavItem {
  id: string;
  name: string;
}

interface CategoryNavProps {
  items: CategoryNavItem[];
  /** Devuelve el id del DOM de la sección de cada categoría. */
  sectionId: (categoryId: string) => string;
}

/**
 * Chips de categorías pegados arriba. Marcan la sección visible y, al tocar,
 * llevan a esa parte de la carta sin recargar.
 */
export function CategoryNav({ items, sectionId }: CategoryNavProps): React.JSX.Element | null {
  const [activeId, setActiveId] = useState<string | null>(items[0]?.id ?? null);
  const navRef = useRef<HTMLElement | null>(null);
  const chipRefs = useRef(new Map<string, HTMLButtonElement>());

  // La categoría activa es la última cuyo título ya pasó por debajo de la barra.
  // Un listener de scroll es más predecible que IntersectionObserver al final de
  // la página, donde la última sección puede no llegar nunca a la franja observada.
  useEffect(() => {
    if (items.length === 0) {
      return;
    }

    let frame = 0;

    function updateActive(): void {
      frame = 0;
      // Margen generoso: las secciones usan `scroll-mt-20`, así que al tocar un
      // chip el título queda por encima de esta línea y el chip se marca.
      const threshold = (navRef.current?.getBoundingClientRect().bottom ?? 0) + 56;
      let current: string | null = items[0]?.id ?? null;

      for (const item of items) {
        const element = document.getElementById(sectionId(item.id));
        if (!element) {
          continue;
        }
        if (element.getBoundingClientRect().top <= threshold) {
          current = item.id;
        } else {
          break;
        }
      }

      setActiveId((previous) => (previous === current ? previous : current));
    }

    function onScroll(): void {
      if (frame === 0) {
        frame = window.requestAnimationFrame(updateActive);
      }
    }

    updateActive();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);

    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame !== 0) {
        window.cancelAnimationFrame(frame);
      }
    };
  }, [items, sectionId]);

  useEffect(() => {
    if (!activeId || !navRef.current) {
      return;
    }
    const chip = chipRefs.current.get(activeId);
    if (!chip) {
      return;
    }
    const nav = navRef.current;
    const target = chip.offsetLeft - nav.clientWidth / 2 + chip.clientWidth / 2;
    nav.scrollTo({ left: Math.max(0, target), behavior: "smooth" });
  }, [activeId]);

  if (items.length === 0) {
    return null;
  }

  function goTo(categoryId: string): void {
    const element = document.getElementById(sectionId(categoryId));
    if (!element) {
      return;
    }
    setActiveId(categoryId);
    element.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div className="sticky top-0 z-10 border-b border-zinc-200 bg-stone-100/95 backdrop-blur supports-[backdrop-filter]:bg-stone-100/80">
      <nav
        ref={navRef}
        className="mx-auto flex w-full max-w-3xl gap-2 overflow-x-auto px-4 py-2.5 [-ms-overflow-style:none] [scrollbar-width:none] sm:px-6 [&::-webkit-scrollbar]:hidden"
        aria-label="Categorías de la carta"
      >
        {items.map((item) => {
          const isActive = item.id === activeId;
          return (
            <button
              key={item.id}
              ref={(node) => {
                if (node) {
                  chipRefs.current.set(item.id, node);
                } else {
                  chipRefs.current.delete(item.id);
                }
              }}
              type="button"
              onClick={() => goTo(item.id)}
              aria-current={isActive ? "true" : undefined}
              className={`shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 ${
                isActive
                  ? "bg-zinc-900 text-white"
                  : "bg-white text-zinc-700 ring-1 ring-inset ring-zinc-200 hover:bg-zinc-50"
              }`}
            >
              {item.name}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
