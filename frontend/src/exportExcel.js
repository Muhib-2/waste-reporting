// Builds a formatted Excel workbook (.xlsx) with two sheets: Summary and Reports.
import { STATUSES, STATUS_INFO } from './status.js';

const GREEN = 'FF039855';
const LIGHT = 'FFECFDF3';
const argb = (hex) => 'FF' + hex.replace('#', '').toUpperCase();
const thin = { style: 'thin', color: { argb: 'FFCBD5E1' } };
const box = { top: thin, left: thin, bottom: thin, right: thin };

function headerRow(row) {
  row.height = 22;
  row.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN } };
    c.alignment = { vertical: 'middle', horizontal: 'left' };
    c.border = box;
  });
}

export async function buildWorkbook({ reports, periodLabel, adminName }) {
  const { default: ExcelJS } = await import('exceljs'); // loaded only when needed
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Kedah Waste Report';
  wb.created = new Date();

  // ---------- Summary ----------
  const sum = wb.addWorksheet('Summary', { views: [{ showGridLines: false }] });
  sum.columns = [{ width: 28 }, { width: 14 }, { width: 14 }];
  sum.mergeCells('A1:C1');
  sum.getCell('A1').value = 'Kedah Waste Report — Report Summary';
  sum.getCell('A1').font = { bold: true, size: 16, color: { argb: GREEN } };
  sum.getCell('A2').value = `Period: ${periodLabel}`;
  sum.getCell('A3').value = `Exported: ${new Date().toLocaleString('en-MY')}${adminName ? ` by ${adminName}` : ''}`;
  [2, 3].forEach((r) => (sum.getCell(`A${r}`).font = { color: { argb: 'FF475569' } }));

  const total = reports.length;
  let r = 5;
  const table = (title, rows) => {
    const h = sum.getRow(r++);
    h.values = [title, 'Reports', '% of total'];
    headerRow(h);
    rows.forEach(([label, count, color]) => {
      const row = sum.getRow(r++);
      row.values = [label, count, total ? count / total : 0];
      row.getCell(3).numFmt = '0%';
      row.eachCell((c) => (c.border = box));
      if (color) row.getCell(1).font = { bold: true, color: { argb: argb(color) } };
    });
    const t = sum.getRow(r++);
    t.values = ['Total', total, total ? 1 : 0];
    t.getCell(3).numFmt = '0%';
    t.eachCell((c) => { c.font = { bold: true }; c.border = box; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: LIGHT } }; });
    r++;
  };
  table('Status', STATUSES.map((s) => [STATUS_INFO[s].label, reports.filter((x) => x.status === s).length, STATUS_INFO[s].color]));
  const cats = [...new Set(reports.map((x) => x.category_name))].sort();
  table('Category', cats.map((c) => [c, reports.filter((x) => x.category_name === c).length]));

  // ---------- Reports ----------
  const ws = wb.addWorksheet('Reports', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = [
    { header: 'ID', key: 'id', width: 8 },
    { header: 'Date', key: 'date', width: 18 },
    { header: 'Title', key: 'title', width: 34 },
    { header: 'Category', key: 'category', width: 22 },
    { header: 'Status', key: 'status', width: 14 },
    { header: 'Reported by', key: 'user', width: 20 },
    { header: 'Address', key: 'address', width: 36 },
    { header: 'Map', key: 'map', width: 14 },
    { header: 'Description', key: 'description', width: 50 },
  ];
  headerRow(ws.getRow(1));

  reports.forEach((rep, i) => {
    const row = ws.addRow({
      id: rep.id,
      date: new Date(rep.created_at),
      title: rep.title,
      category: rep.category_name,
      status: STATUS_INFO[rep.status]?.label ?? rep.status,
      user: rep.user_name,
      address: rep.address_text || '',
      map: { text: 'Open map', hyperlink: `https://www.google.com/maps?q=${rep.latitude},${rep.longitude}` },
      description: rep.description || '',
    });
    row.getCell('date').numFmt = 'dd mmm yyyy, hh:mm';
    row.getCell('map').font = { color: { argb: 'FF2563EB' }, underline: true };
    const color = STATUS_INFO[rep.status]?.color;
    if (color) row.getCell('status').font = { bold: true, color: { argb: argb(color) } };
    row.alignment = { vertical: 'top', wrapText: true };
    row.eachCell({ includeEmpty: true }, (c) => {
      c.border = box;
      if (i % 2 === 1) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
    });
  });
  ws.autoFilter = { from: 'A1', to: `I${reports.length + 1}` };
  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };

  return wb;
}

export async function downloadExcel(opts, filename) {
  const wb = await buildWorkbook(opts);
  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
