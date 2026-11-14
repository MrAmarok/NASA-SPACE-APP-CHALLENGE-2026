import { ChevronRight } from "lucide-react";
import Link from "next/link";

/** "Catégorie › Page" trail above the page title (Figma "Breadcrumb"). */
export function Breadcrumb({ parent, current }: { parent: { href: string; label: string }; current: string }) {
  return (
    <nav aria-label="Fil d’Ariane">
      <ol className="flex items-center gap-1.5">
        <li>
          <Link href={parent.href} className="text-caption text-fg-3 transition-colors hover:text-fg-2">
            {parent.label}
          </Link>
        </li>
        <li aria-hidden>
          <ChevronRight className="size-3 text-fg-3" />
        </li>
        <li aria-current="page" className="text-caption-strong text-accent">
          {current}
        </li>
      </ol>
    </nav>
  );
}
