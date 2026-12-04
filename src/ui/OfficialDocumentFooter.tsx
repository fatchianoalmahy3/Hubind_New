import React from 'react';

function fnv1a32Hex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

export function buildOfficialDocumentId(prefix: string, ...parts: unknown[]): string {
  const cleanPrefix =
    String(prefix || 'DOC')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '') || 'DOC';
  const normalizedPayload = parts
    .map((part) => String(part ?? '').trim().toUpperCase().replace(/\s+/g, ' '))
    .filter((part) => part.length > 0 && part !== '-')
    .join('|');
  const checksum = fnv1a32Hex(`${cleanPrefix}|${normalizedPayload || 'SMKPGRI2PO'}`);
  return `DOC-HUBIN-${cleanPrefix}-${checksum}`;
}

export interface OfficialDocumentFooterProps {
  documentId: string;
  leftContent?: React.ReactNode;
  docCode?: string;
  revisionText?: string;
  note?: string;
  compact?: boolean;
  className?: string;
}

export const OfficialDocumentFooter: React.FC<OfficialDocumentFooterProps> = ({
  documentId,
  leftContent,
  docCode,
  revisionText,
  note,
  compact = false,
  className = '',
}) => {
  const textSizeClass = compact ? 'text-[8pt]' : 'text-[8.5pt]';
  const resolvedLeft =
    leftContent ?? ([docCode, revisionText].filter(Boolean).join(' · ') || null);

  return (
    <div className={`font-serif text-black print-avoid-break ${className}`.trim()}>
      {note ? (
        <div className="text-[10pt] leading-[1.25] text-black mb-1.5">
          {note}
        </div>
      ) : null}
      <div
        className={`border-t border-black pt-1 flex items-center justify-between gap-4 leading-[1.25] text-black ${textSizeClass}`}
      >
        <div className="min-w-0 truncate">
          {resolvedLeft}
        </div>
        <div className="text-right shrink-0 whitespace-nowrap">
          ID Dokumen:{' '}
          <span className="font-mono font-bold tracking-tight">{documentId}</span>
        </div>
      </div>
    </div>
  );
};
