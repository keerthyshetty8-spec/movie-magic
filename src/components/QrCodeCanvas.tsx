import { useEffect, useRef } from 'react';
import QRCode from 'qrcode';

interface QrCodeCanvasProps {
  value: string;
  size?: number;
  label?: string;
}

export function QrCodeCanvas({ value, size = 180, label }: QrCodeCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !value) return;
    QRCode.toCanvas(
      canvas,
      value,
      {
        width: size,
        margin: 2,
        color: {
          dark: '#08070D',
          light: '#F5F2FA',
        },
        errorCorrectionLevel: 'M',
      },
      () => {},
    );
  }, [value, size]);

  return (
    <div className="inline-flex flex-col items-center gap-2 bg-[#F5F2FA] p-3 rounded-xl border border-[#D8B56A]/40">
      <canvas ref={canvasRef} width={size} height={size} aria-label={label || `QR code ${value}`} />
      <span className="font-mono-tabular text-[11px] font-medium text-[#08070D] tracking-tight max-w-[190px] truncate">
        {value}
      </span>
    </div>
  );
}
