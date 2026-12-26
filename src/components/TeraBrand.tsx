import { useId } from 'react';

const PULSE_BARS = [
  { x: -0.215, hx: 0.024, span: 0.095 },
  { x: -0.115, hx: 0.04, span: 0.108 },
  { x: 0.0, hx: 0.022, span: 0.108 },
  { x: 0.112, hx: 0.044, span: 0.108 },
  { x: 0.22, hx: 0.024, span: 0.095 },
] as const;

interface TeraIconMarkProps {
  className?: string;
  boxed?: boolean;
}

/** Ikon 08v Barcode Pulse dalam SVG adaptif untuk UI web, badge header, dan splash. */
export function TeraIconMark({
  className = 'w-6 h-6',
  boxed = false,
}: TeraIconMarkProps) {
  const scale = boxed ? 80 : 178;
  const shift = 0.016;
  const gap = 0.028;
  const rx = Number((0.013 * scale).toFixed(2));
  const barFill = boxed ? '#0A0A0A' : 'currentColor';

  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {boxed ? (
        <rect width="100" height="100" rx="24" fill="#C7FF2E" />
      ) : null}
      {PULSE_BARS.map((b, i) => {
        const w = Number((b.hx * 2 * scale).toFixed(2));
        const h = Number((b.span * 2 * scale).toFixed(2));
        const xTop = Number((50 + (b.x + shift - b.hx) * scale).toFixed(2));
        const yTop = Number((50 - (gap + b.span * 2) * scale).toFixed(2));
        const xBot = Number((50 + (b.x - shift - b.hx) * scale).toFixed(2));
        const yBot = Number((50 + gap * scale).toFixed(2));
        return (
          <g key={i}>
            <rect x={xTop} y={yTop} width={w} height={h} rx={rx} fill={barFill} />
            <rect x={xBot} y={yBot} width={w} height={h} rx={rx} fill={barFill} />
          </g>
        );
      })}
    </svg>
  );
}

interface TeraLogotypeProps {
  className?: string;
  variant?: 'auto' | 'volt' | 'split';
}

/** Logotype Tera terbelah kinetik (#03) yang adaptif terhadap light/dark mode dan skala layar. */
export function TeraLogotype({
  className = 'h-8 w-auto',
  variant = 'auto',
}: TeraLogotypeProps) {
  const uid = useId().replace(/:/g, '_');
  const topClipId = `tera-top-${uid}`;
  const botClipId = `tera-bot-${uid}`;

  const topFill =
    variant === 'volt'
      ? '#0A0A0A'
      : variant === 'split'
        ? '#F7F7F1'
        : 'currentColor';
  const botFill =
    variant === 'volt'
      ? '#0A0A0A'
      : variant === 'split'
        ? '#C7FF2E'
        : 'currentColor';

  return (
    <svg
      viewBox="0 0 320 112"
      role="img"
      aria-label="Tera"
      className={className}
    >
      <defs>
        <clipPath id={topClipId}>
          <rect x="0" y="0" width="320" height="57" />
        </clipPath>
        <clipPath id={botClipId}>
          <rect x="0" y="62" width="320" height="50" />
        </clipPath>
      </defs>
      {variant === 'volt' ? (
        <rect x="2" y="2" width="316" height="108" rx="28" fill="#C7FF2E" />
      ) : null}
      <g clipPath={`url(#${topClipId})`} transform="translate(4, 0)">
        <text
          x="160"
          y="87"
          textAnchor="middle"
          fontFamily="'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', system-ui, sans-serif"
          fontSize="92"
          fontWeight="800"
          letterSpacing="-4.4"
          fill={topFill}
        >
          tera
        </text>
      </g>
      <g clipPath={`url(#${botClipId})`} transform="translate(-4, 0)">
        <text
          x="160"
          y="87"
          textAnchor="middle"
          fontFamily="'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', system-ui, sans-serif"
          fontSize="92"
          fontWeight="800"
          letterSpacing="-4.4"
          fill={botFill}
        >
          tera
        </text>
      </g>
    </svg>
  );
}
