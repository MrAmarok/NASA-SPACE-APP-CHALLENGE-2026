import Link from "next/link";
import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "ghost";
type Size = "md" | "sm";

const base =
  "inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-md transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:shrink-0";

const variants: Record<Variant, string> = {
  primary: "bg-accent text-on-accent hover:bg-accent/90",
  secondary: "border border-line bg-surface-2 text-fg hover:bg-surface-3",
  ghost: "text-accent hover:bg-accent/10",
};

const sizes: Record<Size, string> = {
  md: "h-10 gap-2 px-4 text-body-strong [&_svg]:size-[18px]",
  sm: "h-8 gap-1.5 px-3 text-caption-strong [&_svg]:size-4",
};

export function buttonClasses(variant: Variant = "primary", size: Size = "md", className?: string) {
  return cn(base, variants[variant], sizes[size], className);
}

type CommonProps = {
  variant?: Variant;
  size?: Size;
  leadingIcon?: ReactNode;
  trailingIcon?: ReactNode;
};

export function Button({
  variant,
  size,
  leadingIcon,
  trailingIcon,
  className,
  children,
  type = "button",
  ...props
}: CommonProps & ComponentPropsWithoutRef<"button">) {
  return (
    <button type={type} className={buttonClasses(variant, size, className)} {...props}>
      {leadingIcon}
      {children}
      {trailingIcon}
    </button>
  );
}

export function ButtonLink({
  variant,
  size,
  leadingIcon,
  trailingIcon,
  className,
  children,
  ...props
}: CommonProps & ComponentPropsWithoutRef<typeof Link>) {
  return (
    <Link className={buttonClasses(variant, size, className)} {...props}>
      {leadingIcon}
      {children}
      {trailingIcon}
    </Link>
  );
}

/** 40×40 icon-only button. `label` is required for accessibility. */
export function IconButton({
  label,
  shape = "square",
  className,
  children,
  type = "button",
  ...props
}: { label: string; shape?: "square" | "round" } & ComponentPropsWithoutRef<"button">) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex size-10 shrink-0 items-center justify-center border border-line bg-surface-2 text-fg-2 transition-colors hover:bg-surface-3 hover:text-fg disabled:opacity-40 [&_svg]:size-[18px]",
        shape === "round" ? "rounded-full" : "rounded-md",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}
