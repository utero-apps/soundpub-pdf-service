const mammoth = require('mammoth');
const puppeteer = require('puppeteer');
const PizZip = require('pizzip');
const Docxtemplater = require('docxtemplater');

function buildDocxBuffer(wordBuffer, templateData) {
  const zip = new PizZip(wordBuffer);
  const documentPath = 'word/document.xml';
  const documentXml = zip.file(documentPath)?.asText();
  // ponytail: Repair the known missing brace in the existing Word template.
  // Remove when the stored template has been corrected.
  if (documentXml) zip.file(documentPath, documentXml.replace(/\{\{nama_hari\}(?!\})/g, '{{nama_hari}}'));
  const doc = new Docxtemplater(zip, {
    paragraphLoop: true,
    delimiters: { start: '{{', end: '}}' },
    nullGetter: () => '',
    errorLogging: false,
    linebreaks: true,
  });

  doc.render(templateData);
  return doc.getZip().generate({ type: 'nodebuffer' });
}

async function generatePdfFromWord(wordBuffer, templateData) {
  try {
    const filledDocxBuffer = buildDocxBuffer(wordBuffer, templateData);
    const result = await mammoth.convertToHtml({ buffer: filledDocxBuffer });
    const html = result.value;

    const styledHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <style>
    @page { size: A4; margin: 20mm 18mm; }
    body { font-family: 'Times New Roman', serif; font-size: 12pt; line-height: 1.6; color: #111; }
    p { margin: 0 0 8px 0; text-align: justify; }
    h1, h2, h3 { margin: 16px 0 8px; font-weight: 700; }
    table { border-collapse: collapse; width: 100%; margin: 12px 0; }
    td, th { border: 1px solid #222; padding: 6px 8px; vertical-align: top; }
    ul, ol { margin: 0 0 12px 20px; }
    .watermark { position: fixed; top: 45%; left: 10%; right: 10%; font-size: 54px; opacity: 0.08; text-align: center; transform: rotate(-25deg); z-index: 0; }
    .page { position: relative; z-index: 1; }
  </style>
</head>
<body>
  <div class="watermark">DRAFT - BELUM BERMETERAI</div>
  <div class="page">${html}</div>
</body>
</html>`;

    const browser = await puppeteer.launch({ args: ['--no-sandbox', '--disable-setuid-sandbox'] });
    try {
      const page = await browser.newPage();
      await page.setJavaScriptEnabled(false);
      await page.setOfflineMode(true);
      await page.setContent(styledHtml, { waitUntil: 'load' });
      return await page.pdf({ format: 'A4', printBackground: true, margin: { top: '0mm', right: '0mm', bottom: '0mm', left: '0mm' } });
    } finally {
      await browser.close();
    }
  } catch (error) {
    throw new Error(`PDF generation failed: ${error.message}`);
  }
}

module.exports = { generatePdfFromWord };
