import AdmZip from 'adm-zip';
import { describe, expect, it } from 'vitest';
import { buildDocumentPreview, parseCsvRows, sanitizePreviewHtml } from './documents.preview';

function makeMinimalPptxBuffer(): Buffer {
  const zip = new AdmZip();
  zip.addFile(
    'ppt/slides/slide1.xml',
    Buffer.from(
      `<?xml version="1.0" encoding="UTF-8"?>
      <p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
        <p:cSld><p:spTree>
          <p:sp>
            <p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>
            <p:txBody><a:p><a:r><a:t>Stacks &amp; Queues</a:t></a:r></a:p></p:txBody>
          </p:sp>
          <p:sp>
            <p:nvSpPr><p:nvPr/></p:nvSpPr>
            <p:txBody>
              <a:p><a:r><a:t>LIFO principle: Last In, First Out</a:t></a:r></a:p>
              <a:p><a:r><a:t>Push and Pop run in O(1)</a:t></a:r></a:p>
            </p:txBody>
          </p:sp>
        </p:spTree></p:cSld>
      </p:sld>`,
      'utf8',
    ),
  );
  zip.addFile(
    'ppt/notesSlides/notesSlide1.xml',
    Buffer.from(
      `<p:notes xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
        <a:p><a:r><a:t>Emphasize call stack recursion example.</a:t></a:r></a:p>
      </p:notes>`,
      'utf8',
    ),
  );
  return zip.toBuffer();
}

describe('documents.preview', () => {
  it('sanitizes dangerous tags and inline event handlers from DOCX HTML while keeping safe content', () => {
    const dirty =
      '<h1>Stacks</h1><p onclick="alert(1)">LIFO data structure</p><script>evil()</script><a href="javascript:alert(2)">bad</a><img src="data:image/png;base64,iVBORw0KGgo=" />';
    const clean = sanitizePreviewHtml(dirty);
    expect(clean).toContain('<h1>Stacks</h1>');
    expect(clean).toContain('LIFO data structure');
    expect(clean).toContain('data:image/png;base64,iVBORw0KGgo=');
    expect(clean).not.toMatch(/<script/i);
    expect(clean).not.toMatch(/onclick/i);
    expect(clean).not.toMatch(/javascript:/i);
  });

  it('parses real PPTX slides with titles, bullets, and speaker notes', async () => {
    const pptx = makeMinimalPptxBuffer();
    const preview = await buildDocumentPreview({
      buffer: pptx,
      mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      filename: 'L5-Stacks.pptx',
      pageCount: 1,
    });

    expect(preview.kind).toBe('pptx');
    expect(preview.pageCount).toBe(1);
    expect(preview.slides?.[0]).toEqual({
      index: 1,
      label: 'Slide 1',
      title: 'Stacks & Queues',
      paragraphs: ['LIFO principle: Last In, First Out', 'Push and Pop run in O(1)'],
      tables: [],
      images: [],
      notes: 'Emphasize call stack recursion example.',
    });
  });

  it('parses CSV files into clean table rows including quoted commas', () => {
    const parsed = parseCsvRows('Course,Credits,Title\nCSC201,3,"Data Structures, Algorithms"\n');
    expect(parsed.rows).toEqual([
      ['Course', 'Credits', 'Title'],
      ['CSC201', '3', 'Data Structures, Algorithms'],
    ]);
    expect(parsed.truncated).toBe(false);
  });

  it('returns PDF preview metadata with accurate page count', async () => {
    const preview = await buildDocumentPreview({
      mimeType: 'application/pdf',
      filename: 'L5-Stacks.pdf',
      pageCount: 18,
      pagesJson: [
        { index: 1, label: 'Page 1', text: 'Lecture 5: Stacks', hasImages: false },
        { index: 2, label: 'Page 2', text: 'Operations: push, pop, peek', hasImages: false },
      ],
    });
    expect(preview.kind).toBe('pdf');
    expect(preview.pageCount).toBe(18);
    expect(preview.pages).toHaveLength(2);
  });
});
