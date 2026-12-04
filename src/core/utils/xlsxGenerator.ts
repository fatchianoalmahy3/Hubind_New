import type * as ExcelJSType from 'exceljs';
import {
  HUBIN_SHEETS_BLUEPRINT,
  SheetDefinition,
  isFormulaManagedColumn,
} from '../types/sheetBlueprint';
import { isPhoneFieldKey } from './autoIdHelpers';

export const MASTER_IMPORT_WORKBOOK_SHEET_NAMES = [
  'Master_Guru_Pendamping',
  'Master_Jurusan',
  'Master_Kelas_Walas',
  'Master_DUDI',
  'Master_Siswa_XI',
  'data_plotting',
] as const;

const TEXT_PRESERVED_KEYS = new Set([
  'nis',
  'nik',
  'nip',
  'nipkakomli',
  'pin',
  'nopengajuan',
  'noperizinan',
  'idperizinan',
  'idpenempatan',
  'noseriblangko',
  'nosuratpermohonan',
  'nomorsurat',
]);

function normalizeCellKey(raw: string): string {
  return String(raw || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function shouldForceTextCell(keyOrHeader: string): boolean {
  const norm = normalizeCellKey(keyOrHeader);
  if (TEXT_PRESERVED_KEYS.has(norm)) return true;
  if (isPhoneFieldKey(norm)) return true;
  if (
    norm.includes('hp') ||
    norm.includes('wa') ||
    norm.includes('telp') ||
    norm.includes('kontak') ||
    norm.includes('ortu')
  ) {
    return !norm.includes('nama');
  }
  return false;
}

async function loadExcelJs(): Promise<typeof ExcelJSType> {
  const mod = await import('exceljs');
  const resolved = (mod as any).default?.Workbook ? (mod as any).default : mod;
  return resolved as typeof ExcelJSType;
}

function triggerBrowserDownload(blob: Blob, fileName: string): void {
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.setAttribute('href', url);
  link.setAttribute('download', fileName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function populateFormattedWorksheet(
  ws: ExcelJSType.Worksheet,
  headers: string[],
  keysForFormat: string[],
  bodyMatrix: Array<Array<string | number>>
): void {
  const headerRow = ws.addRow(headers);
  headerRow.font = { bold: true, color: { argb: 'FF0D2645' } };
  headerRow.eachCell((cell) => {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFF1F5F9' },
    };
  });

  const textColIndexes = new Set<number>();
  headers.forEach((h, cIdx) => {
    const colKey = keysForFormat[cIdx] || h || '';
    if (shouldForceTextCell(colKey)) {
      textColIndexes.add(cIdx + 1);
      ws.getColumn(cIdx + 1).numFmt = '@';
    }
  });

  bodyMatrix.forEach((rowValues) => {
    const normalizedRow = rowValues.map((val, cIdx) => {
      if (val === null || val === undefined) return '';
      if (textColIndexes.has(cIdx + 1)) return String(val);
      return val;
    });
    const addedRow = ws.addRow(normalizedRow);
    textColIndexes.forEach((colNumber) => {
      const cell = addedRow.getCell(colNumber);
      cell.numFmt = '@';
      cell.value = cell.value === null || cell.value === undefined ? '' : String(cell.value);
    });
  });

  headers.forEach((h, colIdx) => {
    let maxLen = h.length;
    for (let r = 0; r < bodyMatrix.length; r++) {
      const len = String(bodyMatrix[r]?.[colIdx] ?? '').length;
      if (len > maxLen) maxLen = len;
    }
    ws.getColumn(colIdx + 1).width = Math.min(Math.max(maxLen + 4, 14), 48);
  });
}

const TEMPLATE_HUMAN_RELATION_KEEP = new Set([
  'gurupendamping',
  'namadudi',
  'duditujuan',
  'jurusan',
  'namakakomli',
  'namasiswa',
]);

const TEMPLATE_HIDDEN_INTERNAL_IDS = new Set([
  'id',
  'idkakomli',
  'idjurusan',
  'iddudi',
  'idgurupendamping',
  'idpenempatan',
]);

export async function generateAndDownloadHubinXlsx(
  fileName: string = 'Template_Lengkap_Hubin_SMK_PGRI_2_Ponorogo.xlsx',
  customBlueprint: SheetDefinition[] = HUBIN_SHEETS_BLUEPRINT,
  options: { excludeFormulaRollups?: boolean; masterImportOnly?: boolean } = {}
): Promise<boolean> {
  try {
    const ExcelJS = await loadExcelJs();
    const workbook = new ExcelJS.Workbook();
    const excludeRollups = options.excludeFormulaRollups !== false;
    const blueprint = options.masterImportOnly
      ? MASTER_IMPORT_WORKBOOK_SHEET_NAMES.map((name) =>
          customBlueprint.find((b) => b.sheetName === name)
        ).filter((b): b is SheetDefinition => Boolean(b))
      : customBlueprint;

    blueprint.forEach((def) => {
      const exportHeaders = excludeRollups
        ? def.headers.filter((h) => {
            const norm = normalizeCellKey(h);
            if (TEMPLATE_HIDDEN_INTERNAL_IDS.has(norm)) {
              return false;
            }
            if (isFormulaManagedColumn(def.sheetName, h)) {
              return TEMPLATE_HUMAN_RELATION_KEEP.has(norm);
            }
            return true;
          })
        : def.headers;

      const finalHeaders =
        def.sheetName === 'Master_Siswa_XI' && excludeRollups
          ? (() => {
              const idx = exportHeaders.findIndex((h) => normalizeCellKey(h) === 'jeniskelamin');
              const out = [...exportHeaders];
              const targetIdx = idx !== -1 ? idx + 1 : 4;
              out.splice(targetIdx, 0, 'Jurusan');
              return out;
            })()
          : exportHeaders;

      const sampleRows: Array<Array<string | number>> =
        def.sampleData && def.sampleData.length > 0
          ? def.sampleData.map((row) => finalHeaders.map((h) => row[h] ?? ''))
          : [];

      const safeName = def.sheetName.replace(/[\\/?*[\]:]/g, '').substring(0, 31) || 'Sheet';
      const ws = workbook.addWorksheet(safeName);
      populateFormattedWorksheet(ws, finalHeaders, finalHeaders, sampleRows);
    });

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const outName = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
    triggerBrowserDownload(blob, outName);
    return true;
  } catch (error) {
    console.error('Failed to generate XLSX file:', error);
    return false;
  }
}

export interface ExportColumnDef {
  key: string;
  label: string;
}

export async function exportModuleRowsToXlsx(params: {
  rows: Array<Record<string, any>>;
  columns: ExportColumnDef[];
  sheetName: string;
  fileName: string;
}): Promise<void> {
  const { rows, columns, sheetName, fileName } = params;
  if (!Array.isArray(rows) || rows.length === 0 || columns.length === 0) return;

  const ExcelJS = await loadExcelJs();
  const workbook = new ExcelJS.Workbook();
  const headers = columns.map((c) => c.label);
  const keys = columns.map((c) => c.key);

  const bodyMatrix: Array<Array<string | number>> = rows.map((row) =>
    columns.map((col) => {
      const val = row?.[col.key];
      if (val === null || val === undefined) return '';
      if (shouldForceTextCell(col.key) || shouldForceTextCell(col.label)) {
        return String(val).trim();
      }
      if (typeof val === 'number') return val;
      return String(val);
    })
  );

  const safeSheet = sheetName.replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Data';
  const ws = workbook.addWorksheet(safeSheet);
  populateFormattedWorksheet(ws, headers, keys, bodyMatrix);

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBrowserDownload(blob, fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`);
}

export async function exportModuleTemplateXlsx(params: {
  headers: string[];
  sampleRow: Array<string | number>;
  keys: string[];
  sheetName: string;
  fileName: string;
}): Promise<void> {
  const { headers, sampleRow, keys, sheetName, fileName } = params;
  const ExcelJS = await loadExcelJs();
  const workbook = new ExcelJS.Workbook();
  const safeSheet = sheetName.replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Template';
  const ws = workbook.addWorksheet(safeSheet);
  populateFormattedWorksheet(ws, headers, keys, [sampleRow]);

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBrowserDownload(blob, fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`);
}

function escapeCsvField(val: unknown): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function downloadSingleSheetCsv(
  sheetName: string,
  headers: string[],
  data: any[]
): Promise<void> {
  const lines: string[] = [];
  lines.push(headers.map(escapeCsvField).join(','));
  for (const row of data) {
    lines.push(headers.map((h) => escapeCsvField(row?.[h] ?? '')).join(','));
  }
  const csv = `\uFEFF${lines.join('\r\n')}`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  triggerBrowserDownload(blob, `${sheetName}.csv`);
}

function extractExcelJsCellString(cell: ExcelJSType.Cell): string {
  const v = cell.value;
  if (v === null || v === undefined) return '';
  if (v instanceof Date) {
    return v.toISOString().slice(0, 10);
  }
  if (typeof v === 'object') {
    if ('richText' in v && Array.isArray((v as any).richText)) {
      return (v as any).richText.map((part: any) => part?.text || '').join('').trim();
    }
    if ('text' in v && typeof (v as any).text === 'string') {
      return (v as any).text.trim();
    }
    if ('result' in v) {
      const res = (v as any).result;
      if (res instanceof Date) return res.toISOString().slice(0, 10);
      return res === null || res === undefined ? '' : String(res).trim();
    }
    if ('error' in v) {
      return '';
    }
  }
  if (typeof cell.text === 'string' && cell.text.trim() !== '') {
    return cell.text.trim();
  }
  return String(v).trim();
}

function parseCsvRecords(csvText: string): Array<Record<string, string>> {
  const clean = csvText.replace(/^\uFEFF/, '');
  const matrix: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',' || ch === ';') {
      // Handle comma (and semicolon for Indonesian Excel CSV exports if first header line uses ;)
      if (ch === ';' && matrix.length === 0 && !clean.slice(0, clean.indexOf('\n') === -1 ? clean.length : clean.indexOf('\n')).includes(',')) {
        row.push(field.trim());
        field = '';
      } else if (ch === ',') {
        row.push(field.trim());
        field = '';
      } else {
        field += ch;
      }
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i += 1;
      row.push(field.trim());
      matrix.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      matrix.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field.trim());
    matrix.push(row);
  }

  const nonEmptyRows = matrix.filter((r) => r.some((cell) => cell !== ''));
  if (nonEmptyRows.length <= 1) return [];

  const headers = nonEmptyRows[0].map((h, idx) => h || `Kolom_${idx + 1}`);
  const out: Array<Record<string, string>> = [];
  for (let r = 1; r < nonEmptyRows.length; r++) {
    const vals = nonEmptyRows[r];
    const obj: Record<string, string> = {};
    headers.forEach((h, cIdx) => {
      obj[h] = vals[cIdx] ?? '';
    });
    out.push(obj);
  }
  return out;
}

export interface ParsedWorkbookData {
  sheetNames: string[];
  sheets: Record<string, Array<Record<string, string>>>;
}

export async function readUploadedWorkbookSheets(file: File): Promise<ParsedWorkbookData> {
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith('.csv') || file.type.includes('csv')) {
    const text = await file.text();
    const sheetName = file.name.replace(/\.[^.]+$/, '') || 'CSV';
    return {
      sheetNames: [sheetName],
      sheets: {
        [sheetName]: parseCsvRecords(text),
      },
    };
  }

  const buffer = await file.arrayBuffer();
  const headerBytes = new Uint8Array(buffer.slice(0, 4));
  const isOleLegacyXls =
    headerBytes[0] === 0xd0 &&
    headerBytes[1] === 0xcf &&
    headerBytes[2] === 0x11 &&
    headerBytes[3] === 0xe0;

  if (isOleLegacyXls || (lowerName.endsWith('.xls') && !lowerName.endsWith('.xlsx'))) {
    throw new Error(
      'Format .xls (Excel 97-2003) tidak didukung. Silakan simpan ulang file dalam format .xlsx atau .csv.'
    );
  }

  const ExcelJS = await loadExcelJs();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);

  const sheetNames: string[] = [];
  const sheets: Record<string, Array<Record<string, string>>> = {};

  workbook.worksheets.forEach((ws) => {
    const name = ws.name || `Sheet_${sheetNames.length + 1}`;
    sheetNames.push(name);

    let headerRowIndex = -1;
    const headerByCol = new Map<number, string>();

    ws.eachRow({ includeEmpty: false }, (row, rowNum) => {
      if (headerRowIndex === -1) {
        const candidateHeaders = new Map<number, string>();
        row.eachCell({ includeEmpty: false }, (cell, colNum) => {
          const text = extractExcelJsCellString(cell);
          if (text) candidateHeaders.set(colNum, text);
        });
        if (candidateHeaders.size > 0) {
          headerRowIndex = rowNum;
          const seenNames = new Set<string>();
          candidateHeaders.forEach((title, colNum) => {
            let uniqueTitle = title;
            let suffix = 2;
            while (seenNames.has(uniqueTitle)) {
              uniqueTitle = `${title}_${suffix}`;
              suffix += 1;
            }
            seenNames.add(uniqueTitle);
            headerByCol.set(colNum, uniqueTitle);
          });
        }
      }
    });

    if (headerRowIndex === -1) {
      sheets[name] = [];
      return;
    }

    const rows: Array<Record<string, string>> = [];
    ws.eachRow({ includeEmpty: false }, (row, rowNum) => {
      if (rowNum <= headerRowIndex) return;
      const obj: Record<string, string> = {};
      let hasAny = false;
      headerByCol.forEach((colTitle, colNum) => {
        const val = extractExcelJsCellString(row.getCell(colNum));
        if (val !== '') hasAny = true;
        obj[colTitle] = val;
      });
      if (hasAny) {
        rows.push(obj);
      }
    });

    sheets[name] = rows;
  });

  return { sheetNames, sheets };
}
