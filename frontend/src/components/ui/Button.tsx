import type { ButtonHTMLAttributes, Ref } from "react";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  isLoading?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

// A disabled button is plain grey in every variant, so it is never mistaken for the gold call to action.
// The outline of the secondary button uses the form field border, which is 3:1 against white and the canvas.
const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-blue-700 text-white hover:bg-blue-800 border border-transparent disabled:bg-slate-200 disabled:text-slate-500",
  secondary:
    "bg-white text-slate-800 hover:bg-slate-100 border border-field disabled:border-slate-300 disabled:bg-white disabled:text-slate-400",
  ghost:
    "bg-transparent text-slate-700 hover:bg-slate-100 border border-transparent disabled:bg-transparent disabled:text-slate-400",
  danger:
    "bg-red-600 text-white hover:bg-red-700 border border-transparent disabled:bg-slate-200 disabled:text-slate-500",
};

export function Button({
  variant = "primary",
  isLoading = false,
  disabled,
  className = "",
  children,
  ref,
  ...props
}: ButtonProps) {
  return (
    <button
      ref={ref}
      disabled={disabled || isLoading}
      className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
