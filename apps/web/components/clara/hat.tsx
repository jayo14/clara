import { cn } from "@/lib/utils";

/** The hats Clara wears. One face, one set of accessories per specialty. */
export type HatName = "clara" | "researcher" | "developer" | "document" | "specialist" | "designer" | "growth" | "pm";

export const HAT_LABELS: Record<HatName, string> = {
  clara: "Clara",
  researcher: "Researcher",
  developer: "Developer",
  document: "Documents",
  specialist: "Specialist",
  designer: "Designer",
  growth: "Growth",
  pm: "Project manager",
};

export const HAT_BACKGROUNDS: Record<HatName, string> = {
  clara: "bg-hat-clara",
  researcher: "bg-hat-researcher",
  developer: "bg-hat-developer",
  document: "bg-hat-document",
  specialist: "bg-hat-specialist",
  designer: "bg-hat-designer",
  growth: "bg-hat-growth",
  pm: "bg-hat-pm",
};

const INK = { stroke: "#1F3A2C", strokeWidth: 2.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;

const SHIRT: Record<HatName, string> = {
  clara: "#1F4D36",
  researcher: "#4C8A66",
  developer: "#2B3B33",
  document: "#B9A878",
  specialist: "#C79A2E",
  designer: "#C8553D",
  growth: "#5B8F8A",
  pm: "#8E9A86",
};

function Accessories({ hat }: { readonly hat: HatName }) {
  switch (hat) {
    case "clara":
      return (
        <>
          <path d="M60 98l-11-6v13zM60 98l11-6v13z" fill="#FFF6E2" {...INK} />
          <path d="M90 112l14-26" fill="none" {...INK} />
          <circle cx="105" cy="83" r="2.8" fill="#1F3A2C" />
          <path d="M98 28v12M92 34h12" fill="none" {...INK} />
        </>
      );
    case "researcher":
      return (
        <>
          <circle cx="47" cy="62" r="9.5" fill="#fff" fillOpacity=".45" {...INK} />
          <circle cx="73" cy="62" r="9.5" fill="#fff" fillOpacity=".45" {...INK} />
          <path d="M56.5 61h7" fill="none" {...INK} />
          <path d="M34 104l26-7 26 7v14l-26-7-26 7z" fill="#FFFDF7" {...INK} />
          <path d="M60 97v14" fill="none" {...INK} />
        </>
      );
    case "developer":
      return (
        <>
          <path d="M27 60c-3-26 11-40 33-40s36 14 33 40" fill="none" stroke="#1F3A2C" strokeWidth="4.5" strokeLinecap="round" />
          <rect x="20" y="54" width="11" height="21" rx="5.5" fill="#C9D9C4" {...INK} />
          <rect x="89" y="54" width="11" height="21" rx="5.5" fill="#C9D9C4" {...INK} />
          <rect x="34" y="99" width="52" height="19" rx="4" fill="#FFFDF7" {...INK} />
          <text x="60" y="113" textAnchor="middle" fontFamily="ui-monospace,monospace" fontSize="11" fontWeight="700" fill="#1F4D36">{"</>"}</text>
        </>
      );
    case "document":
      return (
        <>
          <path d="M30 47c8-9 52-9 60 0l-6 9c-14-5-34-5-48 0z" fill="#7BA68A" {...INK} />
          <rect x="66" y="92" width="30" height="27" rx="3" fill="#FFFDF7" {...INK} />
          <path d="M72 101h18M72 107h18M72 113h11" fill="none" stroke="#1F3A2C" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M28 114l17-15" fill="none" stroke="#C9953A" strokeWidth="5" strokeLinecap="round" />
        </>
      );
    case "specialist":
      return (
        <>
          <rect x="42" y="3" width="36" height="26" rx="3" fill="#1F3A2C" {...INK} />
          <rect x="42" y="19" width="36" height="6" fill="#C79A2E" />
          <ellipse cx="60" cy="29" rx="31" ry="6" fill="#1F3A2C" {...INK} />
          <text x="60" y="115" textAnchor="middle" style={{ fontFamily: "var(--font-serif)" }} fontSize="26" fontWeight="600" fill="#FFF6E2">?</text>
        </>
      );
    case "designer":
      return (
        <>
          <ellipse cx="64" cy="27" rx="31" ry="12" fill="#C8553D" {...INK} transform="rotate(-8 60 27)" />
          <circle cx="68" cy="13" r="3.5" fill="#C8553D" {...INK} />
          <path d="M92 114l11-33" fill="none" stroke="#8A6A45" strokeWidth="5" strokeLinecap="round" />
          <path d="M103 81c1-7 5-11 9-13 1 6-1 11-4 14z" fill="#2F6B4B" stroke="#1F3A2C" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="40" cy="108" r="3" fill="#F4D9CF" />
          <circle cx="52" cy="112" r="2.4" fill="#FFF6E2" />
        </>
      );
    case "growth":
      return (
        <>
          <path d="M31 42c6-18 52-18 58 0z" fill="#5B8F8A" {...INK} />
          <path d="M82 42h20" fill="none" {...INK} />
          <rect x="56" y="98" width="12" height="10" rx="2" fill="#FFFDF7" {...INK} />
          <path d="M68 100l24-10v26l-24-10z" fill="#FFFDF7" {...INK} />
          <path d="M98 96q5 4 0 8" fill="none" {...INK} />
        </>
      );
    case "pm":
      return (
        <>
          <path d="M32 44c2-20 54-20 56 0z" fill="#E0B431" {...INK} />
          <rect x="28" y="42" width="64" height="6" rx="3" fill="#E0B431" {...INK} />
          <rect x="66" y="90" width="30" height="29" rx="4" fill="#FFFDF7" {...INK} />
          <path d="M73 90v-4h16v4M72 102l3 3 5-6M72 112h18" fill="none" stroke="#1F3A2C" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );
  }
}

/** Clara wearing a hat. `cropped` frames the face for round avatars. */
export function Hat({
  hat,
  size,
  cropped = false,
  className,
}: {
  readonly hat: HatName;
  readonly size: number;
  readonly cropped?: boolean;
  readonly className?: string;
}) {
  return (
    <svg
      aria-label={`Clara in the ${hat} hat`}
      className={className}
      height={size}
      role="img"
      viewBox={cropped ? "12 0 96 96" : "0 0 120 120"}
      width={size}
    >
      <path d="M22 120c2-20 16-26 38-26s36 6 38 26z" fill={SHIRT[hat]} {...INK} />
      <path d="M60 24c20 0 34 14 34 34s-12 36-34 36S26 78 26 58s14-34 34-34z" fill="#FFF6E2" {...INK} />
      <path d="M26 56c-2-22 14-36 34-36s36 14 34 36c-6-12-16-20-34-20S32 44 26 56z" fill="#2F5D45" {...INK} />
      <ellipse cx="41" cy="71" rx="6" ry="4" fill="#E9B7A0" opacity=".55" />
      <ellipse cx="79" cy="71" rx="6" ry="4" fill="#E9B7A0" opacity=".55" />
      <circle cx="48" cy="62" r="2.8" fill="#1F3A2C" />
      <circle cx="72" cy="62" r="2.8" fill="#1F3A2C" />
      <path d="M51 74q9 8 18 0" fill="none" {...INK} />
      <Accessories hat={hat} />
    </svg>
  );
}

/** A round avatar of Clara in a hat, on that hat's colour. */
export function HatAvatar({ hat, size, className }: { readonly hat: HatName; readonly size: number; readonly className?: string }) {
  return (
    <span
      className={cn(
        "box-content inline-flex flex-none items-center justify-center overflow-hidden rounded-full border border-white",
        HAT_BACKGROUNDS[hat],
        className,
      )}
      style={{ width: size, height: size }}
    >
      <Hat cropped hat={hat} size={size} />
    </span>
  );
}
