import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Sticky top bar. Single line at desktop, 56px tall (under the 80px cap). */
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 w-full border-b border-border bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link
          href="/"
          className="flex items-center gap-2 text-sm font-semibold tracking-tight"
        >
          <span className="flex size-6 items-center justify-center rounded-md bg-primary/15 text-primary">
            <ShieldCheck className="size-4" />
          </span>
          <span>AI-Verify</span>
          <span className="ml-1 hidden font-normal text-muted-foreground sm:inline">
            internal verification
          </span>
        </Link>
        <nav className="flex items-center gap-1">
          <Link href="/" className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}>
            Projects
          </Link>
          <Link href="/generate" className={cn(buttonVariants({ variant: "default", size: "sm" }))}>
            Generate tests
          </Link>
        </nav>
      </div>
    </header>
  );
}
