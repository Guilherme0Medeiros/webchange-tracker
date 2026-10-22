import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const variants = cva("inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50", {
  variants: {
    variant: {
      default: "border border-transparent bg-primary text-background hover:bg-white",
      outline: "border border-control bg-transparent text-foreground hover:border-muted hover:bg-elevated",
      ghost: "text-muted hover:bg-elevated hover:text-foreground",
      destructive: "border border-danger/40 bg-danger/10 text-danger hover:bg-danger/20",
    },
    size: { default: "h-10 px-4 py-2", sm: "h-8 px-3", icon: "h-9 w-9" },
  },
  defaultVariants: { variant: "default", size: "default" },
});

export function Button({ className, variant, size, asChild = false, ...props }: React.ComponentProps<"button"> & VariantProps<typeof variants> & { asChild?: boolean }) {
  const Component = asChild ? Slot : "button";
  return <Component className={cn(variants({ variant, size, className }))} {...props} />;
}
