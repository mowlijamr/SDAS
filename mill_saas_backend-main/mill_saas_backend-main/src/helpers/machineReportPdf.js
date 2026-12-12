import PDFDocument from 'pdfkit';

const PAGE_MARGIN = 36;
const FOOTER_SPACE = 34;
const ROW_HEIGHT = 20;
const HEADER_HEIGHT = 24;

function formatDateTime(value, timeZone) {
  return new Intl.DateTimeFormat('en-GB', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone
  }).format(new Date(value));
}

function drawMetadata(doc, report, machine) {
  const width = doc.page.width - PAGE_MARGIN * 2;
  doc.font('Helvetica-Bold').fontSize(15).fillColor('#000000');
  doc.text('Report — Hourly Summary', PAGE_MARGIN, 28, { width });

  const metadata = [
    `Customer: ${report.customerName || '-'}`,
    `Machine Name: ${machine.machineName || '-'}`,
    `Machine ID: ${machine.machineId || '-'}`,
    `Selected Date Range: ${formatDateTime(report.from, report.timeZone)} - ${formatDateTime(report.to, report.timeZone)}`,
    'Unit: Kgs'
  ];
  let y = 52;
  doc.font('Helvetica').fontSize(8.5).fillColor('#222222');
  for (const line of metadata) {
    const height = doc.heightOfString(line, { width });
    doc.text(line, PAGE_MARGIN, y, { width });
    y += height + 2;
  }
  return y + 7;
}

function getColumnWidths(doc, lotCount) {
  const availableWidth = doc.page.width - PAGE_MARGIN * 2;
  const hourWidth = Math.min(78, availableWidth * 0.18);
  const totalWidth = Math.min(82, availableWidth * 0.19);
  const lotWidth = (availableWidth - hourWidth - totalWidth) / lotCount;
  return [hourWidth, ...Array.from({ length: lotCount }, () => lotWidth), totalWidth];
}

function drawRow(doc, values, widths, y, options = {}) {
  const height = options.height || ROW_HEIGHT;
  let x = PAGE_MARGIN;
  values.forEach((value, index) => {
    const fill = options.header || options.total ? '#000000' : '#FFFFFF';
    const textColor = options.header || options.total ? '#FFFFFF' : '#222222';
    doc.rect(x, y, widths[index], height).fillAndStroke(fill, options.header || options.total ? '#000000' : '#DADADA');
    doc.font(options.header || options.total ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(options.header ? 8.5 : 8)
      .fillColor(textColor);
    doc.text(String(value), x + 3, y + 4, {
      width: widths[index] - 6,
      height: height - 7,
      align: 'center',
      valign: 'center',
      ellipsis: true,
      lineBreak: false
    });
    x += widths[index];
  });
  return y + height;
}

function addMachinePage(doc, report, machine, lots) {
  const layout = lots.length > 4 ? 'landscape' : 'portrait';
  doc.addPage({
    size: 'A4',
    layout,
    margins: { top: PAGE_MARGIN, bottom: FOOTER_SPACE, left: PAGE_MARGIN, right: PAGE_MARGIN }
  });
  const widths = getColumnWidths(doc, lots.length);
  let y = drawMetadata(doc, report, machine);
  const headers = ['Hour', ...lots.map((lot) => `Lot / Production · ${lot}`), 'Total'];
  y = drawRow(doc, headers, widths, y, { header: true, height: HEADER_HEIGHT });
  return { y, widths, layout };
}

export function createMachineReportPdf(report) {
  if (!Array.isArray(report.machines) || !report.machines.length) {
    throw new Error('There is no machine data to include in this report.');
  }

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ autoFirstPage: false, bufferPages: true });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('error', reject);
    doc.on('end', () => resolve(Buffer.concat(chunks)));

    try {
      for (const machine of report.machines) {
        const lots = machine.lots.length ? machine.lots : ['Production'];
        const empty = machine.recordCount === 0;
        const { y: initialY, widths, layout } = addMachinePage(doc, report, machine, lots);
        let y = initialY;
        const pageBottom = () => doc.page.height - FOOTER_SPACE;
        const addContinuationPage = () => {
          doc.addPage({
            size: 'A4',
            layout,
            margins: { top: PAGE_MARGIN, bottom: FOOTER_SPACE, left: PAGE_MARGIN, right: PAGE_MARGIN }
          });
          y = drawMetadata(doc, report, machine);
          y = drawRow(doc, ['Hour', ...lots.map((lot) => `Lot / Production · ${lot}`), 'Total'], widths, y, {
            header: true,
            height: HEADER_HEIGHT
          });
        };

        for (const row of machine.rows) {
          if (y + ROW_HEIGHT > pageBottom()) addContinuationPage();
          const rowValues = [
            row.label,
            ...lots.map((lot) => empty ? '-' : Number(row.lots[lot] || 0).toFixed(2)),
            empty ? '-' : Number(row.total || 0).toFixed(2)
          ];
          y = drawRow(doc, rowValues, widths, y);
        }

        if (y + ROW_HEIGHT > pageBottom()) addContinuationPage();
        const lotTotals = lots.map((lot) => machine.rows.reduce(
          (sum, row) => sum + Number(row.lots[lot] || 0),
          0
        ));
        y = drawRow(doc, [
          'TOTAL',
          ...lotTotals.map((total) => empty ? '-' : total.toFixed(2)),
          empty ? '-' : Number(machine.total || 0).toFixed(2)
        ], widths, y, { total: true });
      }

      const pages = doc.bufferedPageRange();
      for (let pageIndex = pages.start; pageIndex < pages.start + pages.count; pageIndex += 1) {
        doc.switchToPage(pageIndex);
        doc.font('Helvetica').fontSize(8).fillColor('#666666');
        doc.text(
          `Generated ${formatDateTime(report.generatedAt, report.timeZone)}  ·  Page ${pageIndex - pages.start + 1} of ${pages.count}`,
          PAGE_MARGIN,
          doc.page.height - 23,
          { width: doc.page.width - PAGE_MARGIN * 2, align: 'center' }
        );
      }
      doc.end();
    } catch (error) {
      doc.destroy(error);
    }
  });
}
