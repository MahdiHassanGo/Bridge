import Link from "next/link";

type LogoSurface = "dark" | "light";

const SURFACES: Record<LogoSurface, { mark: string; name: string }> = {
  // The landing page header and footer. Gold on white would be too faint, so it stays on dark.
  dark: {
    mark: "text-brand-accent",
    name: "text-white focus-visible:outline-white",
  },
  // White and canvas pages: sign in, register and the CRM.
  light: {
    mark: "text-brand",
    name: "text-ink focus-visible:outline-blue-700",
  },
};

interface LogoProps {
  /** The colour of the page behind the logo. */
  surface?: LogoSurface;
  className?: string;
  onClick?: () => void;
}

/**
 * The Bridge logo: a suspension bridge beside the name. `public/landing/icon.svg` uses the same drawing.
 * Every page uses this one component, and a click always opens the landing page.
 */
export function Logo({
  surface = "light",
  className = "",
  onClick,
}: LogoProps) {
  const colors = SURFACES[surface];
  return (
    <Link
      href="/"
      onClick={onClick}
      aria-label="Bridge home"
      className={`inline-flex items-center gap-2.5 rounded-lg text-2xl font-bold leading-none tracking-[-0.04em] focus-visible:outline-2 focus-visible:outline-offset-4 ${colors.name} ${className}`}
    >
      <svg
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={`h-8 w-8 shrink-0 ${colors.mark}`}
      >
        <path d="M2 22h28M9 6v20M23 6v20" />
        <path d="M2 16Q7 14 9 7Q16 21 23 7Q25 14 30 16" />
      </svg>
      Bridge
    </Link>
  );
}
