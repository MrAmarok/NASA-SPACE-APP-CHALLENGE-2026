"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { IconButton } from "@/components/ui/button";
import { cn } from "@/lib/cn";

type View = {
  /** Index of the first / last fully visible card. */
  first: number;
  last: number;
  /** Cards fully visible at once (= one "page"). */
  perPage: number;
  atStart: boolean;
  atEnd: boolean;
};

/** Cards visible at 1440 px in the design — used until the first measure. */
const DESIGN_PER_PAGE = 4;

/**
 * Hero row (intro + "1–4 of 6" + prev/next) and the horizontally scrolling crew list
 * (CSS scroll-snap) with pagination dots. Cards are passed as children (server-rendered).
 */
export function CrewCarousel({ intro, total, children }: { intro: ReactNode; total: number; children: ReactNode }) {
  const scroller = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>(() => ({
    first: 0,
    last: Math.min(DESIGN_PER_PAGE, total) - 1,
    perPage: DESIGN_PER_PAGE,
    atStart: true,
    atEnd: total <= DESIGN_PER_PAGE,
  }));

  const measure = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    const cards = Array.from(el.children) as HTMLElement[];
    if (cards.length === 0) return;
    const style = getComputedStyle(el);
    const viewLeft = el.scrollLeft + parseFloat(style.paddingLeft) - 1;
    const viewRight = el.scrollLeft + el.clientWidth - parseFloat(style.paddingRight) + 1;

    let first = -1;
    let last = -1;
    cards.forEach((card, i) => {
      if (card.offsetLeft >= viewLeft && card.offsetLeft + card.offsetWidth <= viewRight) {
        if (first < 0) first = i;
        last = i;
      }
    });
    if (first < 0) {
      // Viewport narrower than a card: report the card closest to the left edge.
      const step = cards.length > 1 ? cards[1].offsetLeft - cards[0].offsetLeft : cards[0].offsetWidth;
      first = last = Math.min(cards.length - 1, Math.max(0, Math.round(el.scrollLeft / step)));
    }

    const max = el.scrollWidth - el.clientWidth;
    setView({
      first,
      last,
      perPage: Math.max(1, last - first + 1),
      atStart: el.scrollLeft <= 1,
      atEnd: el.scrollLeft >= max - 1,
    });
  }, []);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(el);
    el.addEventListener("scroll", schedule, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      el.removeEventListener("scroll", schedule);
    };
  }, [measure]);

  /** Distance between two consecutive cards (card width + gap). */
  const step = () => {
    const el = scroller.current;
    const cards = el ? (Array.from(el.children) as HTMLElement[]) : [];
    if (cards.length > 1) return cards[1].offsetLeft - cards[0].offsetLeft;
    return cards[0]?.offsetWidth ?? 0;
  };

  const scrollByPages = (direction: 1 | -1) => {
    scroller.current?.scrollBy({ left: direction * view.perPage * step() });
  };

  const scrollToPage = (page: number) => {
    scroller.current?.scrollTo({ left: page * view.perPage * step() });
  };

  const pages = Math.max(1, Math.ceil(total / view.perPage));
  const activePage = view.atEnd ? pages - 1 : Math.min(pages - 1, Math.floor(view.first / view.perPage));

  return (
    <>
      <div className="flex items-end justify-between gap-6 px-10 pb-6 pt-10">
        {intro}
        <div className="flex shrink-0 items-center gap-4">
          <p className="text-body-sm text-fg-2" aria-live="polite">
            {view.first + 1}–{view.last + 1} of {total}
          </p>
          <IconButton
            label="Previous profiles"
            shape="round"
            aria-controls="crew-list"
            disabled={view.atStart}
            onClick={() => scrollByPages(-1)}
          >
            <ChevronLeft aria-hidden />
          </IconButton>
          <IconButton
            label="Next profiles"
            shape="round"
            aria-controls="crew-list"
            disabled={view.atEnd}
            onClick={() => scrollByPages(1)}
          >
            <ChevronRight aria-hidden />
          </IconButton>
        </div>
      </div>

      <div
        id="crew-list"
        ref={scroller}
        role="region"
        aria-roledescription="carousel"
        aria-label="Crew profiles"
        // pt/pb: room for the hover lift and shadow (overflow-x clips both axes).
        // Edge mask: cards fade out in the side gutters while they scroll past.
        className="relative flex snap-x snap-mandatory scroll-px-10 gap-6 overflow-x-auto scroll-smooth px-10 pb-6 pt-2 [mask-image:linear-gradient(to_right,transparent,#000_40px,#000_calc(100%_-_40px),transparent)] [scrollbar-width:none] motion-reduce:scroll-auto [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </div>

      {pages > 1 && (
        <div className="flex items-center justify-center px-10">
          {Array.from({ length: pages }, (_, page) => {
            const active = page === activePage;
            return (
              <button
                key={page}
                type="button"
                aria-label={`Page ${page + 1} of ${pages}`}
                aria-current={active ? "true" : undefined}
                aria-controls="crew-list"
                onClick={() => scrollToPage(page)}
                className="group flex items-center p-1"
              >
                <span
                  aria-hidden
                  className={cn(
                    "block h-1.5 rounded-full transition-all",
                    active ? "w-6 bg-accent" : "w-1.5 bg-line-strong group-hover:bg-fg-3",
                  )}
                />
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}
