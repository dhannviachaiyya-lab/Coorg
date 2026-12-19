import { useEffect, useRef } from 'react';
import QRCode from 'qrcode';

interface QrCodeProps {
  value: string;
  size?: number;
  ariaLabel?: string;
  onReadyCanvas?: (canvas: HTMLCanvasElement | null) => void;
}

export function QrCode({ value, size = 180, ariaLabel = 'QR code', onReadyCanvas }: QrCodeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    QRCode.toCanvas(
      canvas,
      value || 'https://coorg.app',
      {
        width: size,
        margin: 1,
        color: {
          dark: '#0F172A',
          light: '#FFFFFF',
        },
      },
      (err) => {
        if (err) {
          console.error('QR generation failed:', err);
        }
        onReadyCanvas?.(canvas);
      }
    );
  }, [value, size, onReadyCanvas]);

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      role="img"
      aria-label={ariaLabel}
      className="block max-w-full h-auto"
    />
  );
}
