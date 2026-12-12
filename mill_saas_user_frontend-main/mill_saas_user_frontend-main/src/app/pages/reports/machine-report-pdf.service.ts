import { Injectable } from '@angular/core';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { MachineReportResult } from './reports.service';

export interface SampleMachineReport {
  customerName: string;
  machineName: string;
  machineId: string;
  timeZone: string;
}

@Injectable({ providedIn: 'root' })
export class MachineReportPdfService {
  createPreview(report: MachineReportResult): string {
    const doc = this.createDocument(report);
    return URL.createObjectURL(doc.output('blob'));
  }

  download(report: MachineReportResult): void {
    const doc = this.createDocument(report);
    const dateTag = report.from.slice(0, 10);
    doc.save(`SDAS_Hourly_Summary_${dateTag}.pdf`);
  }

  createSamplePreview(sample: SampleMachineReport): string {
    const doc = this.createSampleDocument(sample);
    return URL.createObjectURL(doc.output('blob'));
  }

  downloadSample(sample: SampleMachineReport): void {
    this.createSampleDocument(sample).save(`SDAS_DEMO_Hourly_Summary_${sample.machineId}.pdf`);
  }

  private createDocument(report: MachineReportResult): jsPDF {
    if (!report.machines.length) {
      throw new Error('There is no machine data to include in this report.');
    }

    const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
    const margin = 36;
    const pageWidth = doc.internal.pageSize.getWidth();

    report.machines.forEach((machine, machineIndex) => {
      if (machineIndex > 0) doc.addPage();

      const lots = machine.lots.length ? machine.lots : ['Lot / Production'];
      const getLotValue = (row: MachineReportResult['machines'][number]['rows'][number], lot: string) => {
        const value = machine.lots.length ? row.lots[lot] : row.total;
        return this.formatAmount(value);
      };
      const body: string[][] = machine.rows.map((row) => [
        row.label,
        ...lots.map((lot) => getLotValue(row, lot)),
        this.formatAmount(row.total)
      ]);
      const totalRowIndex = body.length;
      const lotTotals = lots.map((lot) => machine.lots.length
        ? machine.rows.reduce((sum, row) => sum + Number(row.lots[lot] || 0), 0)
        : machine.total);
      body.push(['TOTAL', ...lotTotals.map((total) => this.formatAmount(total)), this.formatAmount(machine.total)]);

      const range = `${this.formatDateTime(report.from, report.timeZone)} - ${this.formatDateTime(report.to, report.timeZone)}`;
      const startY = this.drawMetadata(doc, {
        customerName: report.customerName,
        machineName: machine.machineName,
        machineId: machine.machineId,
        range,
        timeZone: report.timeZone
      }, margin, pageWidth);

      autoTable(doc, {
        startY,
        head: [['Hour', ...lots.map((lot) => machine.lots.length ? `Lot ${lot}` : lot), 'Total']],
        body,
        margin: { top: startY, bottom: 38, left: margin, right: margin },
        styles: {
          font: 'helvetica',
          fontSize: 8.5,
          cellPadding: { top: 4.5, right: 5, bottom: 4.5, left: 5 },
          lineColor: [218, 218, 218],
          lineWidth: 0.35,
          textColor: [35, 35, 35],
          halign: 'center',
          valign: 'middle'
        },
        headStyles: {
          fillColor: [0, 0, 0],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          halign: 'center'
        },
        columnStyles: {
          0: { cellWidth: 72, halign: 'center' }
        },
        alternateRowStyles: { fillColor: [255, 255, 255] },
        horizontalPageBreak: lots.length > 4,
        horizontalPageBreakRepeat: 0,
        didParseCell: (hook) => {
          if (hook.section === 'body' && hook.row.index === totalRowIndex) {
            hook.cell.styles.fillColor = [0, 0, 0];
            hook.cell.styles.textColor = [255, 255, 255];
            hook.cell.styles.lineColor = [0, 0, 0];
            hook.cell.styles.fontStyle = 'bold';
          }
        },
        didDrawPage: () => {
          this.drawMetadata(doc, {
            customerName: report.customerName,
            machineName: machine.machineName,
            machineId: machine.machineId,
            range,
            timeZone: report.timeZone
          }, margin, pageWidth);
        }
      });
    });

    this.drawPageNumbers(doc, report.generatedAt, report.timeZone);
    return doc;
  }

  private createSampleDocument(sample: SampleMachineReport): jsPDF {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
    const margin = 36;
    const pageWidth = doc.internal.pageSize.getWidth();
    const date = this.todayInTimeZone(sample.timeZone);
    const range = `${date}, 00:00 - ${date}, 23:59`;
    const startY = this.drawMetadata(doc, {
      customerName: sample.customerName || 'Demo customer',
      machineName: sample.machineName,
      machineId: sample.machineId,
      range,
      timeZone: sample.timeZone,
      demo: true
    }, margin, pageWidth);
    const body = Array.from({ length: 24 }, (_, hour) => [
      String(hour).padStart(2, '0'),
      '—',
      '—'
    ]);
    const totalRowIndex = body.length;
    body.push(['TOTAL', '—', '—']);

    autoTable(doc, {
      startY,
      head: [['Hour', 'Lot / Production', 'Total']],
      body,
      margin: { top: startY, bottom: 38, left: margin, right: margin },
      styles: {
        font: 'helvetica',
        fontSize: 8.5,
        cellPadding: { top: 4.5, right: 5, bottom: 4.5, left: 5 },
        lineColor: [218, 218, 218],
        lineWidth: 0.35,
        textColor: [35, 35, 35],
        halign: 'center',
        valign: 'middle'
      },
      headStyles: {
        fillColor: [0, 0, 0],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        halign: 'center'
      },
      columnStyles: {
        0: { cellWidth: 72, halign: 'center' }
      },
      alternateRowStyles: { fillColor: [255, 255, 255] },
      didParseCell: (hook) => {
        if (hook.section === 'body' && hook.row.index === totalRowIndex) {
          hook.cell.styles.fillColor = [0, 0, 0];
          hook.cell.styles.textColor = [255, 255, 255];
          hook.cell.styles.lineColor = [0, 0, 0];
          hook.cell.styles.fontStyle = 'bold';
        }
      },
      didDrawPage: () => {
        this.drawMetadata(doc, {
          customerName: sample.customerName || 'Demo customer',
          machineName: sample.machineName,
          machineId: sample.machineId,
          range,
          timeZone: sample.timeZone,
          demo: true
        }, margin, pageWidth);
      }
    });

    this.drawPageNumbers(doc, new Date().toISOString(), sample.timeZone);
    return doc;
  }

  private drawMetadata(
    doc: jsPDF,
    metadata: {
      customerName: string;
      machineName: string;
      machineId: string;
      range: string;
      timeZone: string;
      demo?: boolean;
    },
    margin: number,
    pageWidth: number
  ): number {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.setTextColor(0, 0, 0);
    doc.text('Report — Hourly Summary', margin, 34);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    let y = 53;
    const maxWidth = pageWidth - margin * 2;
    const writeLine = (label: string, value: string) => {
      const lines = doc.splitTextToSize(`${label}: ${value}`, maxWidth);
      doc.text(lines, margin, y);
      y += lines.length * 11;
    };

    writeLine('Customer', metadata.customerName || '—');
    writeLine('Machine Name', metadata.machineName);
    writeLine('Machine ID', metadata.machineId);
    writeLine('Range', metadata.range);
    doc.text('Unit: Kgs', margin, y);
    y += 11;
    if (metadata.demo) {
      y += 10;
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(140, 80, 0);
      doc.text('DEMO TEMPLATE — NO MACHINE READINGS', margin, y);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(35, 35, 35);
      y += 8;
    }
    return y + 8;
  }

  private drawPageNumbers(doc: jsPDF, generatedAt: string, timeZone: string): void {
    const pageCount = doc.internal.pages.length - 1;
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    for (let page = 1; page <= pageCount; page += 1) {
      doc.setPage(page);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(100, 100, 100);
      doc.text(
        `Generated ${this.formatDateTime(generatedAt, timeZone)}  ·  Page ${page} of ${pageCount}`,
        pageWidth / 2,
        pageHeight - 18,
        { align: 'center' }
      );
    }
  }

  private formatDateTime(value: string, timeZone: string): string {
    return new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone
    }).format(new Date(value));
  }

  private todayInTimeZone(timeZone: string): string {
    const parts = new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      timeZone
    }).formatToParts(new Date());
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return `${values['month']}/${values['day']}/${values['year']}`;
  }

  private formatAmount(value: number | undefined): string {
    return Number.isFinite(Number(value)) ? Number(value).toFixed(2) : '0.00';
  }
}
