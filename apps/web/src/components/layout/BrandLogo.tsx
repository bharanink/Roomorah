export function BrandLogo({
  className = '',
  hideTextOnMobile = false,
}: {
  className?: string;
  hideTextOnMobile?: boolean;
}) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg
        width="34"
        height="34"
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="Roomorah logo"
        className="shrink-0"
      >
        <rect width="64" height="64" rx="16" fill="#4F46E5" />
        <path d="M18 46V26L32 16L46 26V46H37V34H27V46H18Z" fill="#FFFFFF" />
        <rect x="29" y="23" width="6" height="6" rx="1.5" fill="#14B8A6" />
      </svg>
      <span
        className={
          hideTextOnMobile
            ? 'hidden min-[420px]:inline text-xl font-extrabold tracking-tight text-ink-primary'
            : 'text-xl font-extrabold tracking-tight text-ink-primary'
        }
      >
        Roomorah
      </span>
    </span>
  );
}
