import type { ReactNode } from 'react';

interface StageProps {
  /** Current spread number, if a spread is on the table. */
  step?: number | null;
  /** What lies on the table: a spread or the reveal. */
  children?: ReactNode;
  /** The voice meter, set under the table. */
  meter?: ReactNode;
}

/** The felt, the lamp over it, and the quiet frame around the table. */
export function Stage({ step = null, children, meter }: StageProps) {
  return (
    <main className="stage grid h-dvh min-h-[560px] grid-rows-[auto_1fr_auto] px-4 sm:px-8 lg:px-12">
      <header className="relative z-20 flex items-baseline justify-between pt-5 sm:pt-7">
        <h1 className="text-[15px] font-medium tracking-[-0.01em] text-chalk">The Magician</h1>
        <p
          className="text-[13px] tabular-nums text-[var(--chalk-dim)] transition-opacity duration-500"
          style={{ opacity: step === null ? 0 : 1 }}
          aria-live="polite"
        >
          Spread <span className="text-chalk">{step ?? ''}</span>
        </p>
      </header>
      <section className="relative z-0 min-h-0 py-4 sm:py-6">{children}</section>
      <div className="lamp-falloff z-10" aria-hidden />
      <footer className="relative z-20 flex h-16 items-center justify-center pb-3 sm:h-20 sm:pb-5">
        {meter}
      </footer>
    </main>
  );
}
