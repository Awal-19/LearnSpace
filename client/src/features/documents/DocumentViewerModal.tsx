import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  MessageSquare,
  Minimize2,
  MoveHorizontal,
  Presentation,
  RotateCcw,
  Scan,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type * as PdfJsTypes from 'pdfjs-dist';
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, MOTION_FAST, useReducedMotion } from '../../design';
import { ApiError } from '../../lib/apiClient';
import {
  downloadOriginalDocument,
  fetchAuthenticatedUrlBytes,
  fetchDocumentBytes,
  getDocumentPreview,
  type DocumentPreviewPayload,
  type PptxSlidePreview,
} from './documentsApi';

export interface DocumentViewerTarget {
  /** Study document library ID (persistent storage + AWAL context) */
  documentId?: string;
  /** Optional raw content URL for chat message attachments */
  contentUrl?: string;
  /** Optional in-memory File for instant viewing right after upload */
  localFile?: File;
  title: string;
  originalName: string;
  mimeType: string;
  sizeBytes?: number;
  pageCount?: number;
  status?: string;
}

type ViewerFitMode = 'width' | 'page' | 'custom';
type DetectedViewerKind = 'pdf' | 'docx' | 'pptx' | 'csv' | 'text' | 'image';

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2.75;
const ZOOM_STEP = 0.2;

function detectViewerKind(name: string, mime: string): DetectedViewerKind {
  const lowerName = (name || '').toLowerCase();
  const lowerMime = (mime || '').toLowerCase();
  if (lowerMime.startsWith('image/')) return 'image';
  if (lowerMime === 'application/pdf' || lowerName.endsWith('.pdf')) return 'pdf';
  if (lowerMime.includes('wordprocessingml') || lowerName.endsWith('.docx')) return 'docx';
  if (lowerMime.includes('presentationml') || lowerName.endsWith('.pptx')) return 'pptx';
  if (lowerMime.includes('csv') || lowerName.endsWith('.csv')) return 'csv';
  return 'text';
}

function getTypeBadge(kind: DetectedViewerKind, originalName: string) {
  switch (kind) {
    case 'pdf':
      return {
        label: 'PDF',
        Icon: FileText,
        tone: 'bg-accentRed/12 text-accentRed dark:bg-accentRed/20 dark:text-accentRed',
      };
    case 'docx':
      return {
        label: 'DOCX',
        Icon: FileText,
        tone: 'bg-primary-100 text-primary-700 dark:bg-primary-500/20 dark:text-primary-300',
      };
    case 'pptx':
      return {
        label: 'PPTX',
        Icon: Presentation,
        tone: 'bg-highlightYellow/20 text-highlightYellowText dark:bg-highlightYellow/20 dark:text-highlightYellow',
      };
    case 'csv':
      return {
        label: 'CSV',
        Icon: FileSpreadsheet,
        tone: 'bg-success/15 text-success dark:bg-success/20 dark:text-success',
      };
    case 'image':
      return {
        label: 'IMAGE',
        Icon: ImageIcon,
        tone: 'bg-success/15 text-success dark:bg-success/20 dark:text-success',
      };
    default: {
      const ext = originalName.includes('.') ? originalName.split('.').pop()?.toUpperCase() : '';
      return {
        label: ext && ext.length <= 5 ? ext : 'TXT',
        Icon: FileText,
        tone: 'bg-primary-100 text-primary-700 dark:bg-primary-500/20 dark:text-primary-300',
      };
    }
  }
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Lazy-loaded pdfjs-dist handle so the PDF engine only loads when a user opens a PDF
type PdfJsModule = typeof PdfJsTypes;
type PdfDocumentProxy = PdfJsTypes.PDFDocumentProxy;

let pdfJsPromise: Promise<PdfJsModule> | null = null;

/**
 * Safely converts server-generated DOCX HTML into pure React elements without
 * dangerouslySetInnerHTML, preserving headings, lists, formatting, tables, and safe inline images.
 */
function renderSafeHtmlNode(node: ChildNode, key: string): ReactNode {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return null;
  }
  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  const children = Array.from(el.childNodes).map((child, idx) =>
    renderSafeHtmlNode(child, `${key}-${idx}`),
  );

  switch (tag) {
    case 'h1':
      return (
        <h1 key={key} className="mt-5 text-[1.5em] font-bold text-fg">
          {children}
        </h1>
      );
    case 'h2':
      return (
        <h2 key={key} className="mt-4 text-[1.25em] font-bold text-fg">
          {children}
        </h2>
      );
    case 'h3':
      return (
        <h3 key={key} className="mt-3 text-[1.1em] font-semibold text-fg">
          {children}
        </h3>
      );
    case 'h4':
    case 'h5':
    case 'h6':
      return (
        <h4 key={key} className="mt-2.5 text-[1em] font-semibold text-fg">
          {children}
        </h4>
      );
    case 'p':
      return (
        <p key={key} className="leading-relaxed text-fg">
          {children}
        </p>
      );
    case 'strong':
    case 'b':
      return (
        <strong key={key} className="font-bold">
          {children}
        </strong>
      );
    case 'em':
    case 'i':
      return (
        <em key={key} className="italic">
          {children}
        </em>
      );
    case 'u':
      return <u key={key}>{children}</u>;
    case 'sup':
      return <sup key={key}>{children}</sup>;
    case 'sub':
      return <sub key={key}>{children}</sub>;
    case 'br':
      return <br key={key} />;
    case 'hr':
      return <hr key={key} className="my-4 border-line/70" />;
    case 'ul':
      return (
        <ul key={key} className="list-disc space-y-1 pl-6">
          {children}
        </ul>
      );
    case 'ol':
      return (
        <ol key={key} className="list-decimal space-y-1 pl-6">
          {children}
        </ol>
      );
    case 'li':
      return (
        <li key={key} className="leading-relaxed">
          {children}
        </li>
      );
    case 'blockquote':
      return (
        <blockquote
          key={key}
          className="my-3 border-l-2 border-primary-500/50 pl-4 italic text-muted"
        >
          {children}
        </blockquote>
      );
    case 'pre':
      return (
        <pre
          key={key}
          className="my-3 overflow-x-auto rounded-xl bg-surface2/80 p-3 font-mono text-[0.9em]"
        >
          {children}
        </pre>
      );
    case 'code':
      return (
        <code key={key} className="rounded bg-surface2/80 px-1 py-0.5 font-mono text-[0.9em]">
          {children}
        </code>
      );
    case 'table':
      return (
        <div key={key} className="my-4 overflow-x-auto rounded-xl border border-line/80">
          <table className="w-full border-collapse text-left text-[0.92em]">{children}</table>
        </div>
      );
    case 'thead':
      return (
        <thead key={key} className="bg-surface2/80">
          {children}
        </thead>
      );
    case 'tbody':
      return <tbody key={key}>{children}</tbody>;
    case 'tr':
      return (
        <tr key={key} className="border-b border-line/60 last:border-b-0">
          {children}
        </tr>
      );
    case 'th':
      return (
        <th
          key={key}
          className="border-r border-line/50 bg-surface2/75 px-3 py-2 font-semibold text-fg last:border-r-0"
        >
          {children}
        </th>
      );
    case 'td':
      return (
        <td key={key} className="border-r border-line/50 px-3 py-2 text-fg/95 last:border-r-0">
          {children}
        </td>
      );
    case 'a': {
      const href = (el.getAttribute('href') || '').trim();
      const safeHref = /^https?:\/\//i.test(href) ? href : undefined;
      if (!safeHref) return <span key={key}>{children}</span>;
      return (
        <a
          key={key}
          href={safeHref}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-primary-600 underline hover:text-primary-700 dark:text-primary-400"
        >
          {children}
        </a>
      );
    }
    case 'img': {
      const src = (el.getAttribute('src') || '').trim();
      if (!/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i.test(src)) return null;
      return (
        <img
          key={key}
          src={src}
          alt={el.getAttribute('alt') || 'Document image'}
          className="my-3 max-w-full rounded-lg border border-line/60"
        />
      );
    }
    case 'script':
    case 'style':
    case 'iframe':
    case 'object':
    case 'embed':
      return null;
    default:
      return <span key={key}>{children}</span>;
  }
}

const SafeDocxRenderer = memo(function SafeDocxRenderer({ html }: { html: string }) {
  const nodes = useMemo(() => {
    if (typeof DOMParser === 'undefined') return null;
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return Array.from(doc.body.childNodes).map((child, idx) =>
      renderSafeHtmlNode(child, `docx-${idx}`),
    );
  }, [html]);

  return (
    <div data-testid="docx-preview-content" className="space-y-3 leading-relaxed text-fg">
      {nodes}
    </div>
  );
});

async function loadPdfJs(): Promise<PdfJsModule> {
  if (!pdfJsPromise) {
    pdfJsPromise = Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]).then(([pdfjs, workerMod]) => {
      pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default;
      return pdfjs;
    });
  }
  return pdfJsPromise;
}

const PdfCanvasPage = memo(function PdfCanvasPage({
  pdfDoc,
  pageNumber,
  scale,
  baseWidth,
  baseHeight,
  onRegisterElement,
}: {
  pdfDoc: PdfDocumentProxy;
  pageNumber: number;
  scale: number;
  baseWidth: number;
  baseHeight: number;
  onRegisterElement: (pageNumber: number, el: HTMLDivElement | null) => void;
}) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [inView, setInView] = useState(pageNumber <= 3);
  const [rendered, setRendered] = useState(false);
  const [pageSize, setPageSize] = useState<{ width: number; height: number }>({
    width: baseWidth,
    height: baseHeight,
  });

  useEffect(() => {
    const el = wrapperRef.current;
    onRegisterElement(pageNumber, el);
    return () => onRegisterElement(pageNumber, null);
  }, [onRegisterElement, pageNumber]);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry?.isIntersecting) {
          setInView(true);
        }
      },
      { rootMargin: '700px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!inView) return;
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    void (async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const naturalViewport = page.getViewport({ scale: 1 });
        setPageSize((prev) =>
          Math.abs(prev.width - naturalViewport.width) > 1 ||
          Math.abs(prev.height - naturalViewport.height) > 1
            ? { width: naturalViewport.width, height: naturalViewport.height }
            : prev,
        );

        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const viewport = page.getViewport({ scale });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
        canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const task = page.render({
          canvasContext: ctx,
          canvas,
          viewport,
        });
        renderTask = task;
        await task.promise;
        if (!cancelled) {
          setRendered(true);
        }
      } catch (err) {
        // Ignore expected cancellations during rapid zoom changes
        if (
          err &&
          typeof err === 'object' &&
          'name' in err &&
          (err as { name?: string }).name === 'RenderingCancelledException'
        ) {
          return;
        }
      }
    })();

    return () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {
        /* ignore cancellation race */
      }
    };
  }, [inView, pageNumber, pdfDoc, scale]);

  const cssWidth = Math.max(200, Math.floor(pageSize.width * scale));
  const cssHeight = Math.max(260, Math.floor(pageSize.height * scale));

  return (
    <div
      ref={wrapperRef}
      data-page-number={pageNumber}
      className="relative mx-auto flex flex-col items-center"
    >
      <div
        className="relative overflow-hidden rounded-xl border border-line/80 bg-surface shadow-md dark:border-onPrimary/15"
        style={{ width: `${cssWidth}px`, minHeight: `${cssHeight}px` }}
      >
        {!rendered ? (
          <div
            className="absolute inset-0 flex items-center justify-center bg-surface2/60 text-xs font-medium text-muted"
            aria-hidden="true"
          >
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-primary-600" />
            Page {pageNumber}
          </div>
        ) : null}
        <canvas
          ref={canvasRef}
          aria-label={`PDF page ${pageNumber}`}
          className="block max-w-none bg-surface"
        />
      </div>
      <span className="mt-1.5 text-[11px] font-semibold text-muted tabular-nums">
        Page {pageNumber}
      </span>
    </div>
  );
});

const PptxSlideCard = memo(function PptxSlideCard({
  slide,
  zoom,
  onRegisterElement,
}: {
  slide: PptxSlidePreview;
  zoom: number;
  onRegisterElement: (pageNumber: number, el: HTMLDivElement | null) => void;
}) {
  const [showNotes, setShowNotes] = useState(false);
  const widthPx = Math.round(Math.min(1100, Math.max(320, 820 * zoom)));

  return (
    <div
      ref={(el) => onRegisterElement(slide.index, el)}
      data-page-number={slide.index}
      className="mx-auto w-full"
      style={{ maxWidth: `${widthPx}px` }}
    >
      <div className="overflow-hidden rounded-2xl border border-line/85 bg-surface shadow-md dark:border-onPrimary/15 dark:bg-surface2/95">
        <div className="flex items-center justify-between border-b border-line/60 bg-surface2/55 px-5 py-2.5 text-xs font-semibold text-muted">
          <span>{slide.label}</span>
          {slide.images.length > 0 ? (
            <span>
              {slide.images.length} visual{slide.images.length === 1 ? '' : 's'}
            </span>
          ) : null}
        </div>

        <div
          className="min-h-[300px] space-y-4 px-6 py-6 sm:px-9 sm:py-8"
          style={{ fontSize: `${Math.round(15 * Math.min(1.45, Math.max(0.85, zoom)))}px` }}
        >
          {slide.title ? (
            <h3 className="text-[1.35em] font-bold leading-snug text-fg">{slide.title}</h3>
          ) : null}

          {slide.paragraphs.length > 0 ? (
            <ul className="space-y-2 text-[1em] leading-relaxed text-fg/95">
              {slide.paragraphs.map((p, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <span
                    className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary-600 dark:bg-primary-400"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">{p}</span>
                </li>
              ))}
            </ul>
          ) : !slide.title && slide.images.length === 0 && slide.tables.length === 0 ? (
            <p className="text-sm italic text-muted">This slide has no extractable text content.</p>
          ) : null}

          {slide.tables.map((table, tIdx) => (
            <div key={tIdx} className="overflow-x-auto rounded-xl border border-line/80">
              <table className="w-full border-collapse text-left text-[0.9em]">
                <tbody>
                  {table.map((row, rIdx) => (
                    <tr
                      key={rIdx}
                      className={
                        rIdx === 0
                          ? 'bg-surface2/80 font-semibold text-fg'
                          : 'border-t border-line/60 text-fg/90'
                      }
                    >
                      {row.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className="border-r border-line/40 px-3 py-2 last:border-r-0"
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}

          {slide.images.length > 0 ? (
            <div
              className={`grid gap-3 pt-1 ${
                slide.images.length === 1 ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'
              }`}
            >
              {slide.images.map((img, iIdx) => (
                <figure
                  key={iIdx}
                  className="overflow-hidden rounded-xl border border-line/70 bg-surface2/40 p-2"
                >
                  <img
                    src={img.dataUrl}
                    alt={img.alt}
                    className="mx-auto max-h-[360px] w-auto rounded-lg object-contain"
                  />
                </figure>
              ))}
            </div>
          ) : null}
        </div>

        {slide.notes ? (
          <div className="border-t border-line/60 bg-surface2/40 px-5 py-2.5">
            <button
              type="button"
              onClick={() => setShowNotes((v) => !v)}
              className="text-xs font-semibold text-primary-700 hover:underline dark:text-primary-300"
            >
              {showNotes ? 'Hide speaker notes' : 'Show speaker notes'}
            </button>
            {showNotes ? (
              <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-muted">
                {slide.notes}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
});

export function DocumentViewerModal({
  target,
  onClose,
  onAskAwal,
}: {
  target: DocumentViewerTarget | null;
  onClose: () => void;
  onAskAwal?: (target: DocumentViewerTarget) => void;
}) {
  const reduced = useReducedMotion();
  const modalRootRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const pageElementsRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const pdfDocRef = useRef<PdfDocumentProxy | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  const [pdfDoc, setPdfDoc] = useState<PdfDocumentProxy | null>(null);
  const [pdfBaseSize, setPdfBaseSize] = useState<{ width: number; height: number }>({
    width: 612,
    height: 792,
  });
  const [previewData, setPreviewData] = useState<DocumentPreviewPayload | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);

  const [totalPages, setTotalPages] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState('1');

  const [fitMode, setFitMode] = useState<ViewerFitMode>('width');
  const [customZoom, setCustomZoom] = useState(1);
  const [containerSize, setContainerSize] = useState<{ width: number; height: number }>({
    width: 900,
    height: 700,
  });
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const kind = useMemo(
    () =>
      target ? detectViewerKind(target.originalName || target.title, target.mimeType) : 'text',
    [target],
  );
  const typeMeta = useMemo(
    () => getTypeBadge(kind, target?.originalName || target?.title || ''),
    [kind, target?.originalName, target?.title],
  );

  // Measure reading viewport for accurate Fit-to-Width & Fit-to-Page calculations
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || !target) return;
    const update = () => {
      setContainerSize({
        width: Math.max(280, el.clientWidth - 40),
        height: Math.max(300, el.clientHeight - 56),
      });
    };
    update();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update);
      return () => window.removeEventListener('resize', update);
    }
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [target]);

  // Compute effective scale for PDF & visual viewers
  const effectiveScale = useMemo(() => {
    if (kind === 'pdf') {
      const baseW = Math.max(100, pdfBaseSize.width);
      const baseH = Math.max(100, pdfBaseSize.height);
      if (fitMode === 'width') {
        const targetW = Math.min(containerSize.width, 980);
        return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, targetW / baseW));
      }
      if (fitMode === 'page') {
        const byW = containerSize.width / baseW;
        const byH = containerSize.height / baseH;
        return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.min(byW, byH)));
      }
      return customZoom;
    }
    if (fitMode === 'width') return 1;
    if (fitMode === 'page') return 0.9;
    return customZoom;
  }, [
    containerSize.height,
    containerSize.width,
    customZoom,
    fitMode,
    kind,
    pdfBaseSize.height,
    pdfBaseSize.width,
  ]);

  const displayedZoomPercent = useMemo(() => {
    if (kind === 'pdf') {
      const baseW = Math.max(100, pdfBaseSize.width);
      const fitWidthScale = Math.min(containerSize.width, 980) / baseW;
      if (fitMode === 'width') return 100;
      return Math.round((effectiveScale / Math.max(0.25, fitWidthScale)) * 100);
    }
    return Math.round(effectiveScale * 100);
  }, [containerSize.width, effectiveScale, fitMode, kind, pdfBaseSize.width]);

  // Load real document content whenever target opens
  useEffect(() => {
    if (!target) return;
    const controller = new AbortController();
    let createdObjectUrl: string | null = null;

    setLoading(true);
    setError(null);
    setPdfDoc(null);
    setPreviewData(null);
    setImageUrl(null);
    setCurrentPage(1);
    setPageInput('1');
    setTotalPages(Math.max(target.pageCount ?? 1, 1));
    setFitMode('width');
    setCustomZoom(1);
    pageElementsRef.current.clear();

    const destroyPrevPdf = () => {
      if (pdfDocRef.current) {
        void pdfDocRef.current.destroy().catch(() => undefined);
        pdfDocRef.current = null;
      }
    };
    destroyPrevPdf();

    void (async () => {
      try {
        if (kind === 'pdf') {
          let bytes: ArrayBuffer;
          if (target.localFile) {
            bytes = await target.localFile.arrayBuffer();
          } else if (target.documentId) {
            const fetched = await fetchDocumentBytes(target.documentId, controller.signal);
            bytes = fetched.bytes;
          } else if (target.contentUrl) {
            const fetched = await fetchAuthenticatedUrlBytes(target.contentUrl, controller.signal);
            bytes = fetched.bytes;
          } else {
            throw new Error('Document source is unavailable.');
          }

          if (controller.signal.aborted) return;
          const pdfjs = await loadPdfJs();
          if (controller.signal.aborted) return;

          const loadingTask = pdfjs.getDocument({ data: new Uint8Array(bytes) });
          const doc = await loadingTask.promise;
          if (controller.signal.aborted) {
            void doc.destroy().catch(() => undefined);
            return;
          }

          const firstPage = await doc.getPage(1);
          if (controller.signal.aborted) {
            void doc.destroy().catch(() => undefined);
            return;
          }
          const vp = firstPage.getViewport({ scale: 1 });
          pdfDocRef.current = doc;
          setPdfBaseSize({ width: vp.width, height: vp.height });
          setPdfDoc(doc);
          setTotalPages(doc.numPages);
          setLoading(false);
          return;
        }

        if (kind === 'image') {
          if (target.localFile) {
            createdObjectUrl = URL.createObjectURL(target.localFile);
          } else if (target.documentId) {
            const fetched = await fetchDocumentBytes(target.documentId, controller.signal);
            createdObjectUrl = URL.createObjectURL(
              new Blob([fetched.bytes], { type: fetched.mimeType || target.mimeType }),
            );
          } else if (target.contentUrl) {
            const fetched = await fetchAuthenticatedUrlBytes(target.contentUrl, controller.signal);
            createdObjectUrl = URL.createObjectURL(
              new Blob([fetched.bytes], { type: fetched.mimeType || target.mimeType }),
            );
          }
          if (controller.signal.aborted) return;
          setImageUrl(createdObjectUrl);
          setTotalPages(1);
          setLoading(false);
          return;
        }

        // DOCX, PPTX, CSV, TXT -> use server preview endpoint built from stored bytes
        if (target.documentId) {
          const res = await getDocumentPreview(target.documentId, controller.signal);
          if (controller.signal.aborted) return;
          setPreviewData(res.preview);
          setTotalPages(Math.max(res.preview.pageCount || 1, 1));
          setLoading(false);
          return;
        }

        // Plain text / CSV fallback for local/chat attachments without a Document library ID
        if (target.localFile) {
          const raw = await target.localFile.text();
          if (controller.signal.aborted) return;
          setPreviewData({
            kind: 'text',
            pageCount: 1,
            pages: [{ index: 1, label: 'Page 1', text: raw }],
          });
          setTotalPages(1);
          setLoading(false);
          return;
        }

        if (target.contentUrl) {
          const fetched = await fetchAuthenticatedUrlBytes(target.contentUrl, controller.signal);
          if (controller.signal.aborted) return;
          const decoded = new TextDecoder().decode(fetched.bytes);
          setPreviewData({
            kind: 'text',
            pageCount: 1,
            pages: [{ index: 1, label: 'Page 1', text: decoded }],
          });
          setTotalPages(1);
          setLoading(false);
          return;
        }

        throw new Error('Could not load preview for this document.');
      } catch (err) {
        if (controller.signal.aborted) return;
        const msg =
          err instanceof ApiError
            ? err.message
            : err instanceof Error
              ? err.message
              : 'Could not open this document right now.';
        setError(msg);
        setLoading(false);
      }
    })();

    return () => {
      controller.abort();
      destroyPrevPdf();
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [kind, retryToken, target]);

  // Sync current page while scrolling multi-page PDF / PPTX / TXT views
  const handleScroll = useCallback(() => {
    const container = scrollContainerRef.current;
    if (!container || pageElementsRef.current.size <= 1) return;
    const containerRect = container.getBoundingClientRect();
    const anchorY = containerRect.top + containerRect.height * 0.35;

    let closestPage = 1;
    let closestDist = Number.POSITIVE_INFINITY;
    for (const [pageNum, el] of pageElementsRef.current.entries()) {
      const rect = el.getBoundingClientRect();
      const centerY = rect.top + rect.height / 2;
      const dist = Math.abs(centerY - anchorY);
      if (dist < closestDist) {
        closestDist = dist;
        closestPage = pageNum;
      }
    }
    setCurrentPage((prev) => {
      if (prev !== closestPage) {
        setPageInput(String(closestPage));
      }
      return closestPage;
    });
  }, []);

  const registerPageElement = useCallback((pageNum: number, el: HTMLDivElement | null) => {
    if (el) {
      pageElementsRef.current.set(pageNum, el);
    } else {
      pageElementsRef.current.delete(pageNum);
    }
  }, []);

  const scrollToPage = useCallback(
    (rawPage: number) => {
      const clamped = Math.max(1, Math.min(totalPages, Math.round(rawPage)));
      setCurrentPage(clamped);
      setPageInput(String(clamped));
      const el = pageElementsRef.current.get(clamped);
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
      }
    },
    [reduced, totalPages],
  );

  const handleZoomIn = useCallback(() => {
    const base = fitMode === 'custom' ? customZoom : effectiveScale;
    const next = Math.min(MAX_ZOOM, Number((base + ZOOM_STEP).toFixed(2)));
    setFitMode('custom');
    setCustomZoom(next);
  }, [customZoom, effectiveScale, fitMode]);

  const handleZoomOut = useCallback(() => {
    const base = fitMode === 'custom' ? customZoom : effectiveScale;
    const next = Math.max(MIN_ZOOM, Number((base - ZOOM_STEP).toFixed(2)));
    setFitMode('custom');
    setCustomZoom(next);
  }, [customZoom, effectiveScale, fitMode]);

  const handleToggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await modalRootRef.current?.requestFullscreen?.();
      } else {
        await document.exitFullscreen?.();
      }
    } catch {
      /* Fullscreen API not available on some mobile browsers */
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Lock background scroll & wire keyboard navigation while open
  useEffect(() => {
    if (!target) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA';

      if (e.key === 'Escape') {
        if (document.fullscreenElement) return;
        e.preventDefault();
        onClose();
        return;
      }
      if (inInput) return;

      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        if (totalPages > 1 && currentPage < totalPages) {
          e.preventDefault();
          scrollToPage(currentPage + 1);
        }
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        if (totalPages > 1 && currentPage > 1) {
          e.preventDefault();
          scrollToPage(currentPage - 1);
        }
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        handleZoomIn();
      } else if (e.key === '-') {
        e.preventDefault();
        handleZoomOut();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [currentPage, handleZoomIn, handleZoomOut, onClose, scrollToPage, target, totalPages]);

  const handleDownload = useCallback(async () => {
    if (!target || downloading) return;
    setDownloading(true);
    try {
      if (target.documentId) {
        await downloadOriginalDocument(target.documentId, target.originalName || target.title);
      } else if (target.localFile) {
        const url = URL.createObjectURL(target.localFile);
        const a = document.createElement('a');
        a.href = url;
        a.download = target.originalName || target.localFile.name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      } else if (target.contentUrl) {
        const fetched = await fetchAuthenticatedUrlBytes(target.contentUrl);
        const url = URL.createObjectURL(
          new Blob([fetched.bytes], { type: fetched.mimeType || target.mimeType }),
        );
        const a = document.createElement('a');
        a.href = url;
        a.download = target.originalName || target.title;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      }
    } catch {
      /* ignore download cancel */
    } finally {
      setDownloading(false);
    }
  }, [downloading, target]);

  const handlePageInputKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      const parsed = Number.parseInt(pageInput, 10);
      if (Number.isFinite(parsed)) {
        scrollToPage(parsed);
      } else {
        setPageInput(String(currentPage));
      }
    }
  };

  const pdfPageNumbers = useMemo(
    () => (pdfDoc ? Array.from({ length: pdfDoc.numPages }, (_, i) => i + 1) : []),
    [pdfDoc],
  );

  const supportsFullscreen = typeof document !== 'undefined' && Boolean(document.fullscreenEnabled);

  const showPageNavigation =
    totalPages > 1 && (kind === 'pdf' || kind === 'pptx' || previewData?.kind === 'text');

  const content = (
    <AnimatePresence>
      {target ? (
        <motion.div
          ref={modalRootRef}
          key="document-viewer-modal"
          role="dialog"
          aria-modal="true"
          aria-label={`Document viewer: ${target.title}`}
          data-testid="document-viewer-modal"
          initial={reduced ? { opacity: 1 } : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0 }}
          transition={MOTION_FAST}
          className="fixed inset-0 z-50 flex flex-col bg-app/95 text-fg backdrop-blur-2xl dark:bg-primary-950/96"
        >
          {/* Header Bar */}
          <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line/80 bg-surface/90 px-3 py-2.5 shadow-xs backdrop-blur-xl dark:border-onPrimary/12 dark:bg-surface2/85 sm:px-5">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${typeMeta.tone}`}
              >
                <typeMeta.Icon className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h2
                    className="truncate text-sm font-bold text-fg sm:text-base"
                    title={target.originalName || target.title}
                  >
                    {target.title}
                  </h2>
                  <span
                    className={`hidden shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide sm:inline-flex ${typeMeta.tone}`}
                  >
                    {typeMeta.label}
                  </span>
                </div>
                <p className="truncate text-xs font-medium text-muted">
                  {typeMeta.label}
                  {totalPages > 1 ? ` · ${totalPages} ${kind === 'pptx' ? 'slides' : 'pages'}` : ''}
                  {target.sizeBytes ? ` · ${formatBytes(target.sizeBytes)}` : ''}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              {onAskAwal ? (
                <button
                  type="button"
                  onClick={() => onAskAwal(target)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary-600 px-3.5 text-xs font-semibold text-onPrimary shadow-sm transition-colors hover:bg-primary-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50"
                >
                  <MessageSquare className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">Ask AWAL about this document</span>
                  <span className="sm:hidden">Ask AWAL</span>
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => void handleDownload()}
                disabled={downloading}
                aria-label="Download document"
                title="Download document"
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line/85 bg-surface/90 px-3 text-xs font-semibold text-fg transition-colors hover:bg-surface2 disabled:opacity-50 dark:border-onPrimary/15 dark:bg-surface2/80"
              >
                {downloading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span className="hidden md:inline">Download</span>
              </button>

              {supportsFullscreen ? (
                <button
                  type="button"
                  onClick={() => void handleToggleFullscreen()}
                  aria-label={isFullscreen ? 'Exit full screen' : 'Enter full screen'}
                  title={isFullscreen ? 'Exit full screen' : 'Full screen'}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-line/85 bg-surface/90 text-fg transition-colors hover:bg-surface2 dark:border-onPrimary/15 dark:bg-surface2/80"
                >
                  {isFullscreen ? (
                    <Minimize2 className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Maximize2 className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              ) : null}

              <button
                type="button"
                onClick={onClose}
                aria-label="Close document viewer"
                title="Close (Esc)"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-line/85 bg-surface/90 text-fg transition-colors hover:bg-surface2 dark:border-onPrimary/15 dark:bg-surface2/80"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </header>

          {/* Controls Toolbar (Page navigation + Zoom + Fit controls) */}
          <div className="flex shrink-0 flex-wrap items-center justify-center gap-2 border-b border-line/60 bg-surface/75 px-3 py-2 text-xs backdrop-blur-md dark:border-onPrimary/10 dark:bg-surface2/60">
            {showPageNavigation ? (
              <div className="flex items-center gap-1 rounded-full border border-line/80 bg-surface px-1.5 py-0.5 shadow-xs dark:border-onPrimary/15 dark:bg-surface2">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => scrollToPage(currentPage - 1)}
                  aria-label="Previous page"
                  title="Previous page"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full text-fg transition-colors hover:bg-surface2 disabled:opacity-35 dark:hover:bg-onPrimary/10"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <div className="flex items-center gap-1 px-1 font-semibold tabular-nums text-fg">
                  <input
                    type="text"
                    inputMode="numeric"
                    aria-label="Current page"
                    value={pageInput}
                    onChange={(e) => setPageInput(e.target.value.replace(/[^\d]/g, ''))}
                    onBlur={() => {
                      const parsed = Number.parseInt(pageInput, 10);
                      if (Number.isFinite(parsed) && parsed !== currentPage) {
                        scrollToPage(parsed);
                      } else {
                        setPageInput(String(currentPage));
                      }
                    }}
                    onKeyDown={handlePageInputKeyDown}
                    className="h-6 w-10 rounded-md border border-line/70 bg-surface2/60 px-1 text-center text-xs font-semibold text-fg focus:border-primary-500 focus:outline-none"
                  />
                  <span className="text-muted">/ {totalPages}</span>
                </div>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => scrollToPage(currentPage + 1)}
                  aria-label="Next page"
                  title="Next page"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full text-fg transition-colors hover:bg-surface2 disabled:opacity-35 dark:hover:bg-onPrimary/10"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ) : null}

            <div className="flex items-center gap-1 rounded-full border border-line/80 bg-surface px-1.5 py-0.5 shadow-xs dark:border-onPrimary/15 dark:bg-surface2">
              <button
                type="button"
                onClick={handleZoomOut}
                disabled={effectiveScale <= MIN_ZOOM + 0.01}
                aria-label="Zoom out"
                title="Zoom out (-)"
                className="inline-flex h-7 w-7 items-center justify-center rounded-full text-fg transition-colors hover:bg-surface2 disabled:opacity-35 dark:hover:bg-onPrimary/10"
              >
                <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <span
                data-testid="viewer-zoom-level"
                className="min-w-[44px] text-center font-semibold tabular-nums text-fg"
              >
                {displayedZoomPercent}%
              </span>
              <button
                type="button"
                onClick={handleZoomIn}
                disabled={effectiveScale >= MAX_ZOOM - 0.01}
                aria-label="Zoom in"
                title="Zoom in (+)"
                className="inline-flex h-7 w-7 items-center justify-center rounded-full text-fg transition-colors hover:bg-surface2 disabled:opacity-35 dark:hover:bg-onPrimary/10"
              >
                <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex items-center gap-1 rounded-full border border-line/80 bg-surface p-0.5 shadow-xs dark:border-onPrimary/15 dark:bg-surface2">
              <button
                type="button"
                onClick={() => setFitMode('width')}
                aria-pressed={fitMode === 'width'}
                title="Fit to width"
                className={`inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold transition-colors ${
                  fitMode === 'width'
                    ? 'bg-primary-600 text-onPrimary'
                    : 'text-muted hover:bg-surface2 hover:text-fg dark:hover:bg-onPrimary/10'
                }`}
              >
                <MoveHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Fit width</span>
              </button>
              <button
                type="button"
                onClick={() => setFitMode('page')}
                aria-pressed={fitMode === 'page'}
                title="Fit to page"
                className={`inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold transition-colors ${
                  fitMode === 'page'
                    ? 'bg-primary-600 text-onPrimary'
                    : 'text-muted hover:bg-surface2 hover:text-fg dark:hover:bg-onPrimary/10'
                }`}
              >
                <Scan className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Fit page</span>
              </button>
            </div>
          </div>

          {/* Main Scrollable Document Reading Surface */}
          <div
            ref={scrollContainerRef}
            onScroll={handleScroll}
            className="flex-1 overflow-auto px-3 py-5 sm:px-6 sm:py-6"
          >
            {loading ? (
              <div className="mx-auto flex max-w-md flex-col items-center justify-center gap-3 py-24 text-center">
                <Loader2 className="h-8 w-8 animate-spin text-primary-600" aria-hidden="true" />
                <p className="text-sm font-semibold text-fg">Loading {target.title}…</p>
                <p className="text-xs text-muted">
                  Preparing your document for crisp full-screen reading.
                </p>
              </div>
            ) : error ? (
              <div className="mx-auto mt-12 max-w-md rounded-2xl border border-danger/35 bg-danger/10 p-6 text-center">
                <AlertCircle className="mx-auto h-8 w-8 text-danger" aria-hidden="true" />
                <h3 className="mt-3 text-sm font-bold text-fg">Could not load document preview</h3>
                <p className="mt-1 text-xs text-muted">{error}</p>
                <div className="mt-4 flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setRetryToken((n) => n + 1)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary-600 px-4 text-xs font-semibold text-onPrimary hover:bg-primary-700"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Retry
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownload()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-xs font-semibold text-fg hover:bg-surface2"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Download file
                  </button>
                </div>
              </div>
            ) : kind === 'pdf' && pdfDoc ? (
              <motion.div
                initial={reduced ? { opacity: 1 } : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={MOTION_FAST}
                className="space-y-5 pb-10"
              >
                {pdfPageNumbers.map((pageNum) => (
                  <PdfCanvasPage
                    key={pageNum}
                    pdfDoc={pdfDoc}
                    pageNumber={pageNum}
                    scale={effectiveScale}
                    baseWidth={pdfBaseSize.width}
                    baseHeight={pdfBaseSize.height}
                    onRegisterElement={registerPageElement}
                  />
                ))}
              </motion.div>
            ) : kind === 'image' && imageUrl ? (
              <div className="flex min-h-full items-center justify-center pb-8">
                <img
                  src={imageUrl}
                  alt={target.title}
                  className="rounded-xl border border-line/80 bg-surface shadow-lg transition-all duration-150"
                  style={
                    fitMode === 'page'
                      ? {
                          maxHeight: `${containerSize.height}px`,
                          maxWidth: '100%',
                          objectFit: 'contain',
                        }
                      : fitMode === 'width'
                        ? { maxWidth: '100%', height: 'auto' }
                        : {
                            width: `${Math.round(effectiveScale * 100)}%`,
                            maxWidth: 'none',
                            height: 'auto',
                          }
                  }
                />
              </div>
            ) : previewData?.kind === 'docx' && previewData.html ? (
              <div
                className="mx-auto w-full rounded-2xl border border-line/85 bg-surface px-6 py-7 shadow-md dark:border-onPrimary/15 dark:bg-surface2/95 sm:px-10 sm:py-9"
                style={{
                  maxWidth: `${Math.round(Math.min(1150, Math.max(320, 820 * effectiveScale)))}px`,
                  fontSize: `${Math.round(15 * Math.min(1.5, Math.max(0.85, effectiveScale)))}px`,
                }}
              >
                <SafeDocxRenderer html={previewData.html} />
              </div>
            ) : previewData?.kind === 'pptx' && previewData.slides ? (
              <div className="space-y-6 pb-10">
                {previewData.slides.map((slide) => (
                  <PptxSlideCard
                    key={slide.index}
                    slide={slide}
                    zoom={effectiveScale}
                    onRegisterElement={registerPageElement}
                  />
                ))}
              </div>
            ) : previewData?.kind === 'csv' && previewData.rows ? (
              <div
                className="mx-auto w-full overflow-hidden rounded-2xl border border-line/85 bg-surface shadow-md dark:border-onPrimary/15 dark:bg-surface2/95"
                style={{
                  maxWidth: `${Math.round(Math.min(1300, Math.max(360, 960 * effectiveScale)))}px`,
                }}
              >
                {previewData.truncated ? (
                  <div className="border-b border-line/60 bg-surface2/60 px-4 py-2 text-xs font-medium text-muted">
                    Showing first {previewData.rows.length} of {previewData.totalRows} rows.
                    Download the file to view all rows.
                  </div>
                ) : null}
                <div className="overflow-x-auto">
                  <table
                    className="w-full border-collapse text-left"
                    style={{
                      fontSize: `${Math.round(13 * Math.min(1.45, Math.max(0.85, effectiveScale)))}px`,
                    }}
                  >
                    {previewData.rows.length > 0 ? (
                      <>
                        <thead>
                          <tr className="bg-surface2/85 font-semibold text-fg">
                            {previewData.rows[0]!.map((col, cIdx) => (
                              <th
                                key={cIdx}
                                className="border-b border-r border-line/70 px-3 py-2.5 last:border-r-0"
                              >
                                {col}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {previewData.rows.slice(1).map((row, rIdx) => (
                            <tr
                              key={rIdx}
                              className="border-b border-line/50 text-fg/90 hover:bg-surface2/40"
                            >
                              {row.map((cell, cIdx) => (
                                <td
                                  key={cIdx}
                                  className="border-r border-line/40 px-3 py-2 last:border-r-0"
                                >
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </>
                    ) : null}
                  </table>
                </div>
              </div>
            ) : previewData?.pages && previewData.pages.length > 0 ? (
              <div className="space-y-5 pb-10">
                {previewData.pages.map((page) => (
                  <div
                    key={page.index}
                    ref={(el) => registerPageElement(page.index, el)}
                    data-page-number={page.index}
                    className="mx-auto w-full rounded-2xl border border-line/85 bg-surface px-6 py-6 shadow-md dark:border-onPrimary/15 dark:bg-surface2/95 sm:px-9 sm:py-8"
                    style={{
                      maxWidth: `${Math.round(Math.min(1150, Math.max(320, 820 * effectiveScale)))}px`,
                    }}
                  >
                    <div className="mb-3 border-b border-line/50 pb-2 text-xs font-semibold text-muted">
                      {page.label}
                    </div>
                    <pre
                      className="whitespace-pre-wrap break-words font-sans leading-relaxed text-fg"
                      style={{
                        fontSize: `${Math.round(15 * Math.min(1.5, Math.max(0.85, effectiveScale)))}px`,
                      }}
                    >
                      {page.text || '(No text content on this page)'}
                    </pre>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mx-auto mt-16 max-w-md text-center text-sm text-muted">
                No preview content available for this file. You can download it above to open it
                locally.
              </div>
            )}
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(content, document.body);
}
