import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-full text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/90",
        secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/80",
        outline: "border border-border bg-card hover:bg-secondary",
        destructive: "bg-destructive text-white hover:bg-destructive/90",
      },
      size: {
        default: "h-11 px-5",
        sm: "h-8 px-3 text-xs",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "button";
  return <Comp className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-3xl border border-border bg-card text-card-foreground", className)} {...props} />;
}

export function Badge({ className, ...props }: React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={cn("inline-flex items-center rounded-full bg-secondary px-2 py-0.5 text-xs font-medium", className)}
      {...props}
    />
  );
}

export const inputClass =
  "h-11 w-full rounded-full border border-border bg-[#161616] px-4 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring";
export const labelClass = "mb-1 block text-sm font-medium";

export function Notice({ code }: { code?: string }) {
  if (!code) return null;
  const cancelled = code.startsWith("cancelled-") ? `Cancelled ${code.slice("cancelled-".length)} existing bookings.` : null;
  const text =
    cancelled ||
    {
      saved: "Saved.",
      declined: "Declined. The customer received your reason on Telegram.",
      invalid: "Check the form and try again.",
      "in-use": "This is used by existing bookings. Turn it off instead of deleting it.",
      image: "Choose a JPG, PNG or WebP image under 5 MB.",
      r2: "Image storage is not configured. Add the R2 environment variables.",
      own: "You can't remove your own admin access.",
      conflict: "That time was just taken. Pick another.",
      unavailable: "That time is not available.",
      sent: "Broadcast finished. Sent and failed counts are below.",
    }[code];
  if (!text) return null;
  return <p className="mb-4 rounded-lg bg-secondary px-3 py-2 text-sm">{text}</p>;
}
