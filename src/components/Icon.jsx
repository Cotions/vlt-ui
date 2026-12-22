/* Minimal inline stroke icon set shared by vlt-ui components. */

const PATHS = {
  back:     <><path d="M20 12H4.5" /><path d="M10.6 5.6 4.2 12l6.4 6.4" /></>,
  check:    <><path d="M4.5 12.6 9.5 17.5 19.5 6.9" /></>,
  close:    <><path d="M6 6l12 12" /><path d="M18 6 6 18" /></>,
  code:     <><path d="m8.5 7.5-4.5 4.5 4.5 4.5" /><path d="m15.5 7.5 4.5 4.5-4.5 4.5" /><path d="m13.5 5.5-3 13" /></>,
  copy:     <><rect x="8.5" y="8.5" width="11.5" height="11.5" rx="1.8" /><path d="M15.5 8.5V5.8A1.8 1.8 0 0 0 13.7 4H5.8A1.8 1.8 0 0 0 4 5.8v7.9a1.8 1.8 0 0 0 1.8 1.8h2.7" /></>,
  download: <><path d="M12 3.8v10.8" /><path d="M7.4 10.4 12 15l4.6-4.6" /><path d="M4.5 18.6h15" /></>,
  eye:      <><path d="M2.8 12S6.3 5.5 12 5.5 21.2 12 21.2 12 17.7 18.5 12 18.5 2.8 12 2.8 12z" /><circle cx="12" cy="12" r="2.8" /></>,
  next:     <><path d="M4 12h15.5" /><path d="M13.4 5.6 19.8 12l-6.4 6.4" /></>,
  layers:   <><path d="M12 3.8 20.5 8.3 12 12.8 3.5 8.3z" /><path d="M3.5 12.3 12 16.8l8.5-4.5" /><path d="M3.5 16.2 12 20.7l8.5-4.5" /></>,
  refresh:  <><path d="M20.5 12a8.5 8.5 0 1 1-2.6-6.1" /><path d="M20.8 4.2v5h-5" /></>,
  sparkle:  <><path d="M12 3.5c.6 4.4 2.3 6.6 6.5 8.5-4.2 1.9-5.9 4.1-6.5 8.5-.6-4.4-2.3-6.6-6.5-8.5 4.2-1.9 5.9-4.1 6.5-8.5z" /><path d="M19 3v3.4" /><path d="M17.3 4.7h3.4" /></>,
  upload:   <><path d="M12 14.6V3.8" /><path d="M7.4 8.4 12 3.8l4.6 4.6" /><path d="M4.5 18.6h15" /></>,
  warn:     <><path d="M12 4.4 21 19.6H3z" /><path d="M12 10v4.2" /><path d="M12 17.1h.01" /></>,
};

export default function Icon({ name, size = 16, className = "", style }) {
  const d = PATHS[name];
  if (!d) return null;
  return (
    <svg
      className={`icon${className ? ` ${className}` : ""}`}
      style={style}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {d}
    </svg>
  );
}
