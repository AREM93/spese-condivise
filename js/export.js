/* ============================================================
   Esportazione della cronistoria: Excel (.xlsx), CSV, PDF.
   Tutto avviene nel browser: nessun dato esce dal dispositivo.
   Uso: SpeseExport.esporta("xlsx" | "csv" | "pdf", report)
   dove report = { righe, riepilogo, situazione } (preparato da app.js).
   ============================================================ */
(() => {
  "use strict";

  const COLONNE = [
    { key: "data", titolo: "Data", larghezza: 17 },
    { key: "tipo", titolo: "Tipo", larghezza: 16 },
    { key: "pagante", titolo: "Chi paga", larghezza: 11 },
    { key: "beneficiario", titolo: "A favore di", larghezza: 16 },
    { key: "descrizione", titolo: "Descrizione", larghezza: 40 },
    { key: "importo", titolo: "Importo (€)", larghezza: 13, euro: true },
    { key: "saldo", titolo: "Saldo Adriano (€)", larghezza: 17, euro: true },
  ];
  const NOTA_SALDO =
    "Saldo Adriano: positivo = Giulia deve ad Adriano; negativo = Adriano deve a Giulia.";

  // -------------------- Utility --------------------
  const pad = (n) => String(n).padStart(2, "0");
  const dataBreve = (d) =>
    `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const oggi = () => {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  const numIt = (n) =>
    new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
  const euro = (n) => numIt(n) + " €";
  const nomeFile = (ext) => `spese-condivise-${oggi()}.${ext}`;

  // Consegna il file: su telefono/iPad apre il menu Condividi (Salva su File,
  // WhatsApp, Mail…); sul computer lo scarica.
  async function consegna(blob, nome) {
    const file = new File([blob], nome, { type: blob.type });
    const touch = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    if (touch && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: nome });
        return;
      } catch (e) {
        if (e && e.name === "AbortError") return; // l'utente ha chiuso il menu
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = nome;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  // -------------------- CSV (pensato per Excel in italiano) --------------------
  function csv(report) {
    const cella = (v) => {
      const s = String(v ?? "");
      return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const valore = (r, c) =>
      c.key === "data" ? dataBreve(r.data) : c.euro ? numIt(r[c.key]) : r[c.key];
    const linee = [COLONNE.map((c) => cella(c.titolo)).join(";")];
    for (const r of report.righe) linee.push(COLONNE.map((c) => cella(valore(r, c))).join(";"));
    // BOM: fa riconoscere a Excel gli accenti e il simbolo €.
    return new Blob(["\ufeff" + linee.join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" });
  }

  // -------------------- XLSX (scritto a mano, senza librerie) --------------------
  const xml = (s) =>
    String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const colonna = (i) => String.fromCharCode(65 + i);
  // Data JS -> numero seriale Excel (ora locale)
  const serialeExcel = (d) => (d.getTime() - d.getTimezoneOffset() * 60000) / 86400000 + 25569;

  // Stili: 0 normale · 1 intestazione · 2 data · 3 euro · 4 grassetto · 5 euro grassetto · 6 titolo
  const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="dd/mm/yyyy hh:mm"/><numFmt numFmtId="165" formatCode="#,##0.00 &quot;€&quot;;[Red]\\-#,##0.00 &quot;€&quot;"/></numFmts>
<fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF4F46E5"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="7">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="165" fontId="2" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

  function foglio(report) {
    const righe = [];
    let n = 0;
    const riga = (celle) => {
      n++;
      const xs = celle
        .map((c, i) => {
          if (c == null) return "";
          const ref = colonna(i) + n;
          if (typeof c.n === "number") return `<c r="${ref}" s="${c.s || 0}"><v>${c.n}</v></c>`;
          return `<c r="${ref}" s="${c.s || 0}" t="inlineStr"><is><t xml:space="preserve">${xml(c.t)}</t></is></c>`;
        })
        .join("");
      righe.push(`<row r="${n}">${xs}</row>`);
    };

    riga([{ t: "Spese Condivise — Adriano & Giulia", s: 6 }]);
    riga([{ t: `Cronistoria esportata il ${dataBreve(new Date())}` }]);
    riga([{ t: report.situazione, s: 4 }]);
    riga([]);
    const intestazione = n + 1;
    riga(COLONNE.map((c) => ({ t: c.titolo, s: 1 })));
    for (const r of report.righe) {
      riga([
        { n: serialeExcel(r.data), s: 2 },
        { t: r.tipo },
        { t: r.pagante },
        { t: r.beneficiario },
        { t: r.descrizione },
        { n: r.importo, s: 3 },
        { n: r.saldo, s: 3 },
      ]);
    }
    const ultima = n;
    riga([]);
    riga([{ t: "Riepilogo", s: 4 }]);
    for (const [etichetta, valore] of report.riepilogo) {
      riga([{ t: etichetta }, null, null, null, null, { n: valore, s: 5 }]);
    }
    riga([]);
    riga([{ t: NOTA_SALDO }]);

    const cols = COLONNE.map(
      (c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.larghezza}" customWidth="1"/>`
    ).join("");
    const filtro =
      report.righe.length > 0
        ? `<autoFilter ref="A${intestazione}:${colonna(COLONNE.length - 1)}${ultima}"/>`
        : "";
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetViews><sheetView workbookViewId="0"><pane ySplit="${intestazione}" topLeftCell="A${intestazione + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>${cols}</cols>
<sheetData>${righe.join("")}</sheetData>${filtro}
</worksheet>`;
  }

  function xlsx(report) {
    const files = {
      "[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
      "_rels/.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
      "xl/workbook.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Cronistoria" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      "xl/_rels/workbook.xml.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
      "xl/styles.xml": STYLES,
      "xl/worksheets/sheet1.xml": foglio(report),
    };
    return new Blob([zip(files)], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
  }

  // Archivio ZIP minimo (senza compressione), sufficiente per un .xlsx.
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[i] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function zip(files) {
    const enc = new TextEncoder();
    const parti = [];
    const centrale = [];
    let offset = 0;
    for (const [nome, testo] of Object.entries(files)) {
      const nomeB = enc.encode(nome);
      const dati = enc.encode(testo);
      const crc = crc32(dati);
      const loc = new DataView(new ArrayBuffer(30));
      loc.setUint32(0, 0x04034b50, true);
      loc.setUint16(4, 20, true);
      loc.setUint16(6, 0x0800, true); // nomi in UTF-8
      loc.setUint32(14, crc, true);
      loc.setUint32(18, dati.length, true);
      loc.setUint32(22, dati.length, true);
      loc.setUint16(26, nomeB.length, true);
      parti.push(new Uint8Array(loc.buffer), nomeB, dati);

      const cen = new DataView(new ArrayBuffer(46));
      cen.setUint32(0, 0x02014b50, true);
      cen.setUint16(4, 20, true);
      cen.setUint16(6, 20, true);
      cen.setUint16(8, 0x0800, true);
      cen.setUint32(16, crc, true);
      cen.setUint32(20, dati.length, true);
      cen.setUint32(24, dati.length, true);
      cen.setUint16(28, nomeB.length, true);
      cen.setUint32(42, offset, true);
      centrale.push(new Uint8Array(cen.buffer), nomeB);
      offset += 30 + nomeB.length + dati.length;
    }
    const dimCentrale = centrale.reduce((s, b) => s + b.length, 0);
    const fine = new DataView(new ArrayBuffer(22));
    const nFile = Object.keys(files).length;
    fine.setUint32(0, 0x06054b50, true);
    fine.setUint16(8, nFile, true);
    fine.setUint16(10, nFile, true);
    fine.setUint32(12, dimCentrale, true);
    fine.setUint32(16, offset, true);
    return new Blob([...parti, ...centrale, new Uint8Array(fine.buffer)]);
  }

  // -------------------- PDF (jsPDF caricato solo quando serve) --------------------
  function caricaScript(src) {
    return new Promise((ok, ko) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = ok;
      s.onerror = () => ko(new Error("Impossibile caricare " + src));
      document.head.appendChild(s);
    });
  }
  async function jsPDFPronto() {
    if (!(window.jspdf && window.jspdf.jsPDF)) await caricaScript("vendor/jspdf.umd.min.js");
    const { jsPDF } = window.jspdf;
    if (!jsPDF.API.autoTable) await caricaScript("vendor/jspdf.plugin.autotable.min.js");
    return jsPDF;
  }

  async function pdf(report) {
    const jsPDF = await jsPDFPronto();
    const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    const W = doc.internal.pageSize.getWidth();

    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.text("Spese Condivise - Adriano & Giulia", 14, 16);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(107, 114, 128);
    doc.text(`Cronistoria esportata il ${dataBreve(new Date())}`, 14, 22);
    doc.setTextColor(67, 56, 202);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text(report.situazione, 14, 30);
    doc.setTextColor(17, 24, 39);

    const idxEuro = COLONNE.map((c, i) => (c.euro ? i : -1)).filter((i) => i >= 0);
    const colStyles = {};
    idxEuro.forEach((i) => (colStyles[i] = { halign: "right" }));
    colStyles[4] = { cellWidth: 80 };

    doc.autoTable({
      startY: 35,
      head: [COLONNE.map((c) => c.titolo)],
      body: report.righe.map((r) => [
        dataBreve(r.data), r.tipo, r.pagante, r.beneficiario, r.descrizione,
        euro(r.importo), euro(r.saldo),
      ]),
      styles: { font: "helvetica", fontSize: 9, cellPadding: 1.8 },
      headStyles: { fillColor: [79, 70, 229], textColor: 255 },
      alternateRowStyles: { fillColor: [243, 244, 246] },
      columnStyles: colStyles,
      didParseCell: (d) => {
        if (d.section !== "body") return;
        const tipo = report.righe[d.row.index].tipoKey;
        if (tipo === "saldo") d.cell.styles.fillColor = [220, 252, 231];
        else if (tipo === "anticipo") d.cell.styles.fillColor = [254, 243, 199];
      },
      didDrawPage: () => {
        const p = doc.internal.getCurrentPageInfo().pageNumber;
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
        doc.setTextColor(107, 114, 128);
        doc.text(`Pagina ${p}`, W - 14, doc.internal.pageSize.getHeight() - 8, { align: "right" });
        doc.setTextColor(17, 24, 39);
      },
    });

    doc.autoTable({
      startY: doc.lastAutoTable.finalY + 8,
      head: [["Riepilogo", "Importo"]],
      body: report.riepilogo.map(([k, v]) => [k, euro(v)]),
      styles: { font: "helvetica", fontSize: 10, cellPadding: 1.8 },
      headStyles: { fillColor: [79, 70, 229], textColor: 255 },
      columnStyles: { 1: { halign: "right" } },
      tableWidth: 120,
    });
    doc.setFontSize(8);
    doc.setTextColor(107, 114, 128);
    doc.text(NOTA_SALDO, 14, doc.lastAutoTable.finalY + 6);

    return doc.output("blob");
  }

  // -------------------- API pubblica --------------------
  async function esporta(formato, report) {
    const blob =
      formato === "xlsx" ? xlsx(report) : formato === "csv" ? csv(report) : await pdf(report);
    await consegna(blob, nomeFile(formato));
  }

  window.SpeseExport = { esporta, _xlsx: xlsx, _csv: csv, _pdf: pdf };
})();
