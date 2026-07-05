import * as React from "react";
import { cn } from "@/lib/utils";

/** Shimmer-less block placeholder; pair with the layout of the real content. */
function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("animate-pulse rounded-md bg-muted", className)} {...props} />;
}

export { Skeleton };
