type JourneyPassportNavigationProps = { showBack: boolean; onBack: () => void; onNext: () => void; disabled: boolean; label: string };

export function JourneyPassportNavigation({ showBack, onBack, onNext, disabled, label }: JourneyPassportNavigationProps) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[#eadfce] bg-[#FFFDFC]/95 backdrop-blur-md shadow-[0_-8px_24px_rgba(42,33,28,0.06)]">
      <div className="mx-auto flex w-full max-w-[1440px] items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-10">
        {showBack ? (
          <button
            type="button"
            onClick={onBack}
            className="min-h-11 rounded-full px-4 py-2.5 text-sm font-semibold text-[#2A211C] transition hover:bg-[#f8eddd] focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-[#2A211C]"
          >
            <span aria-hidden="true">← </span>Back
          </button>
        ) : (
          <span />
        )}
        {label ? (
          <button
            type="button"
            disabled={disabled}
            onClick={onNext}
            className="min-h-12 rounded-full bg-[#F5951C] px-7 py-2.5 text-sm font-bold text-[#2A211C] shadow-[0_10px_24px_rgba(245,149,28,.32)] transition hover:-translate-y-0.5 hover:bg-[#F5951C] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2A211C] disabled:cursor-not-allowed disabled:bg-[#cdbca6] disabled:shadow-none disabled:hover:translate-y-0 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
          >
            {label}
            <span aria-hidden="true"> →</span>
          </button>
        ) : null}
      </div>
    </div>
  );
}
