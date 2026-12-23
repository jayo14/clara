import type { ReactNode } from "react";

/*
 * Clara's line icons, drawn on a 24px grid. They inherit the text colour and take the stroke
 * weight of the place they sit in.
 */

const PATHS = {
  plus: <path d="M12 5v14M5 12h14" />,
  home: <path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  chat: <path d="M21 12a8 8 0 0 1-11.7 7L4 20l1.1-4.6A8 8 0 1 1 21 12z" />,
  task: (
    <>
      <rect height="16" rx="4" width="18" x="3" y="4" />
      <path d="M8 12l3 3 5-6" />
    </>
  ),
  person: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c1-5 5-7 8-7s7 2 8 7" />
    </>
  ),
  folder: <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
  capabilities: (
    <>
      <rect height="7" rx="2" width="7" x="3" y="3" />
      <rect height="7" rx="2" width="7" x="14" y="3" />
      <rect height="7" rx="2" width="7" x="3" y="14" />
      <path d="M17.5 14v7M14 17.5h7" />
    </>
  ),
  bell: <path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9zM10 20a2.2 2.2 0 0 0 4 0" />,
  plug: <path d="M9 3v6M15 3v6M6 9h12v4a6 6 0 0 1-12 0zM12 19v2" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  sliders: (
    <>
      <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" />
      <circle cx="16" cy="6" r="2" />
      <circle cx="10" cy="12" r="2" />
      <circle cx="18" cy="18" r="2" />
    </>
  ),
  send: <path d="M12 19V5M6 11l6-6 6 6" />,
  external: <path d="M7 17L17 7M8 7h9v9" />,
  check: <path d="M5 12l5 5 9-10" />,
  cursor: <path d="M5 3l14 7-6 2-2 6z" />,
  hand: (
    <path d="M8 12V6a1.5 1.5 0 0 1 3 0v5M11 11V4.5a1.5 1.5 0 0 1 3 0V11M14 11V6a1.5 1.5 0 0 1 3 0v8a6 6 0 0 1-6 6c-3 0-4-2-6-5l-1-2a1.5 1.5 0 0 1 2.5-1.5L8 14" />
  ),
  frame: <path d="M7 3v18M17 3v18M3 7h18M3 17h18" />,
  text: <path d="M5 6V4h14v2M12 4v16M9 20h6" />,
  shield: <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  stop: <rect fill="currentColor" height="10" rx="2" width="10" x="7" y="7" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

export function Icon({
  name,
  size = 18,
  weight = 1.8,
  className,
}: {
  readonly name: IconName;
  readonly size?: number;
  readonly weight?: number;
  readonly className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      height={size}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={weight}
      viewBox="0 0 24 24"
      width={size}
    >
      {PATHS[name]}
    </svg>
  );
}
