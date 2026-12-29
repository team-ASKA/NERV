import { encode } from 'uqr';
import { useMemo } from 'react';

/** A QR code drawn here, so no link is sent to any other service to make one. */
export function Qr({ text, label, className }: { text: string; label: string; className?: string }) {
  const { size, path } = useMemo(() => {
    const { size, data } = encode(text, { ecc: 'M', border: 3 });
    let path = '';
    data.forEach((row, y) => row.forEach((on, x) => {
      if (on) path += `M${x} ${y}h1v1h-1z`;
    }));
    return { size, path };
  }, [text]);
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges" className={className}>
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
