"use client";

import { useEffect, useState } from "react";

interface SectionNavProps {
  links: Array<{ href: string; label: string }>;
  linkClassName: string;
}

/**
 * The header links to the page sections. The link of the section in the middle of the screen is
 * marked. A section names its link in `data-nav`, so two sections can share one link.
 * Without JavaScript these are plain links.
 */
export function SectionNav({ links, linkClassName }: SectionNavProps) {
  const [current, setCurrent] = useState<string | null>(null);

  useEffect(() => {
    if (typeof IntersectionObserver !== "function") return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          setCurrent((entry.target as HTMLElement).dataset.nav ?? null);
        }
      },
      // A line across the middle of the screen: only the section under it counts.
      { rootMargin: "-50% 0px -50% 0px" },
    );
    for (const section of document.querySelectorAll("main > section")) {
      observer.observe(section);
    }
    return () => observer.disconnect();
  }, []);

  return (
    <nav aria-label="Page sections" className="hidden md:block">
      <ul className="flex gap-4 lg:gap-8">
        {links.map((link) => (
          <li key={link.href}>
            <a
              href={link.href}
              aria-current={current === link.href ? "location" : undefined}
              className={`relative after:absolute after:inset-x-0 after:-bottom-1.5 after:h-0.5 after:origin-left after:scale-x-0 after:rounded-full after:bg-brand-accent motion-safe:after:transition-transform motion-safe:after:duration-300 aria-[current]:text-white aria-[current]:after:scale-x-100 ${linkClassName}`}
            >
              {link.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
