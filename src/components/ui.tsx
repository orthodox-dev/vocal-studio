import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

const buttonStyles = cva(
  "inline-flex items-center justify-center gap-2 rounded-full font-medium transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50 min-h-11 px-5 select-none",
  {
    variants: {
      variant: {
        primary: "bg-primary text-ink",
        quiet: "bg-surface-2 text-fg",
        ghost: "bg-transparent text-fg",
        clay: "bg-clay text-ink",
      },
      size: {
        sm: "h-8 min-h-8 gap-1 px-2 text-xs",
        md: "text-base",
        lg: "min-h-12 px-6 text-lg",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonStyles>;

export function Button({ className, variant, size, type = "button", ...props }: ButtonProps) {
  return <button type={type} className={cn(buttonStyles({ variant, size }), className)} {...props} />;
}

export function Chip({
  active,
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      type="button"
      className={cn(
        "min-h-11 shrink-0 rounded-full px-4 text-sm font-medium transition-colors duration-200",
        active ? "bg-primary text-ink" : "bg-surface-2 text-muted",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}
