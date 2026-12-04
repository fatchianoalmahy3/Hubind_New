import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QrCodeSvgProps {
  value: string;
  size?: number;
  className?: string;
  label?: string;
  sublabel?: string;
  emptyText?: string;
}

/**
 * Generates a scannable QR code data URL rendered in a standard <img> element (zero raw HTML injection).
 */
export const QrCodeSvg: React.FC<QrCodeSvgProps> = ({
  value,
  size = 84,
  className = '',
  label,
  sublabel,
  emptyText = 'Link Maps belum tersedia',
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const cleanValue = String(value || '').trim();

  useEffect(() => {
    let cancelled = false;
    if (!cleanValue) {
      setQrDataUrl('');
      return;
    }

    QRCode.toDataURL(cleanValue, {
      margin: 1,
      width: size * 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
    })
      .then((dataUrl) => {
        if (!cancelled) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });

    return () => {
      cancelled = true;
    };
  }, [cleanValue, size]);

  if (!cleanValue || !qrDataUrl) {
    return (
      <div
        className={`inline-flex flex-col items-center justify-center p-2 border border-dashed border-slate-300 rounded-lg bg-slate-50 text-center ${className}`}
        style={{ minWidth: size + 16 }}
      >
        <div
          className="flex items-center justify-center text-[9px] text-slate-500 font-sans px-1"
          style={{ width: size, height: Math.max(48, Math.round(size * 0.72)) }}
        >
          {emptyText}
        </div>
        {label && <span className="text-[8.5pt] font-normal text-black font-serif mt-1">{label}</span>}
      </div>
    );
  }

  return (
    <div className={`inline-flex flex-col items-center bg-white text-center px-1 py-0.5 ${className}`}>
      <img
        src={qrDataUrl}
        width={size}
        height={size}
        alt={label ? `QR Code ${label}` : 'QR Code'}
        className="block"
        style={{ width: size, height: size }}
      />
      {label && (
        <span className="text-[8.5pt] font-normal text-black font-serif mt-0.5 leading-tight">
          {label}
        </span>
      )}
      {sublabel && (
        <span className="text-[7.5pt] text-black font-mono leading-tight max-w-[140px] truncate">
          {sublabel}
        </span>
      )}
    </div>
  );
};
