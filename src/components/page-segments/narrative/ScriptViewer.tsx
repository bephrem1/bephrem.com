import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Cross2Icon, DownloadIcon } from '@radix-ui/react-icons';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { FunctionComponent, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import { Dialog, DialogClose, DialogPortal, DialogTitle } from '../../shared/shadcn/components/ui/dialog';

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
const ZOOM_STEP = 2.4;
const PAGE_GAP = 12;

type ScriptViewerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  pages: readonly string[];
  downloadSrc: string;
  filename: string;
  pageWidth: number;
  pageHeight: number;
};

type ZoomAnchor = {
  clientX: number;
  clientY: number;
  x: number;
  y: number;
};

const ScriptViewer: FunctionComponent<ScriptViewerProps> = ({
  open,
  onOpenChange,
  title,
  pages,
  downloadSrc,
  filename,
  pageWidth,
  pageHeight
}) => {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef(1);
  const anchorRef = useRef<ZoomAnchor | null>(null);
  const dragRef = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const [fit, setFit] = useState({ frameHeight: 0, pageHeight: 0, width: 0, narrow: false });
  const [zoom, setZoom] = useState(1);
  const [grabbing, setGrabbing] = useState(false);
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null);

  const setScroller = useCallback((node: HTMLDivElement | null) => {
    scrollerRef.current = node;
    setScrollEl(node);
  }, []);

  const applyZoom = useCallback((next: number, clientX: number, clientY: number) => {
    const scroller = scrollerRef.current;
    const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next));
    if (!scroller || Math.abs(clamped - zoomRef.current) < 0.001) return;
    const rect = scroller.getBoundingClientRect();
    anchorRef.current = {
      clientX,
      clientY,
      x: (scroller.scrollLeft + (clientX - rect.left)) / zoomRef.current,
      y: (scroller.scrollTop + (clientY - rect.top)) / zoomRef.current
    };
    zoomRef.current = clamped;
    setZoom(clamped);
  }, []);

  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const scroller = scrollerRef.current;
    if (!anchor || !scroller) return;
    anchorRef.current = null;
    const rect = scroller.getBoundingClientRect();
    scroller.scrollLeft = anchor.x * zoom - (anchor.clientX - rect.left);
    scroller.scrollTop = anchor.y * zoom - (anchor.clientY - rect.top);
  }, [zoom]);

  useLayoutEffect(() => {
    if (!scrollEl) return;
    const shell = scrollEl.closest('[data-script-shell]');
    const mobileQuery = window.matchMedia('(max-width: 639px)');
    const measure = () => {
      const narrow = mobileQuery.matches;
      let width = 0;
      let frameHeight = 0;
      let imageHeight = 0;
      if (narrow && shell instanceof HTMLElement) {
        const shellStyle = getComputedStyle(shell);
        const padX = parseFloat(shellStyle.paddingLeft) + parseFloat(shellStyle.paddingRight);
        const padY = parseFloat(shellStyle.paddingTop) + parseFloat(shellStyle.paddingBottom);
        const availW = shell.clientWidth - padX;
        const availH = shell.clientHeight - padY;
        width = Math.max(0, Math.floor(availW));
        frameHeight = Math.max(0, Math.floor(availH));
        imageHeight = width > 0 ? Math.max(1, Math.floor(width * (pageHeight / pageWidth))) : 0;
      } else {
        frameHeight = Math.floor(scrollEl.clientHeight);
        imageHeight = frameHeight;
        width = frameHeight > 0 ? Math.round(frameHeight * (pageWidth / pageHeight)) : 0;
      }
      setFit((current) =>
        current.frameHeight === frameHeight &&
        current.pageHeight === imageHeight &&
        current.width === width &&
        current.narrow === narrow
          ? current
          : { frameHeight, pageHeight: imageHeight, width, narrow }
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(scrollEl);
    if (shell instanceof HTMLElement) observer.observe(shell);
    mobileQuery.addEventListener('change', measure);
    return () => {
      observer.disconnect();
      mobileQuery.removeEventListener('change', measure);
    };
  }, [scrollEl, pageWidth, pageHeight]);

  useEffect(() => {
    if (!open) return;
    zoomRef.current = 1;
    setZoom(1);
    scrollerRef.current?.scrollTo(0, 0);
  }, [open, downloadSrc]);

  useEffect(() => {
    const scroller = scrollEl;
    if (!open || !scroller) return;

    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
      applyZoom(zoomRef.current * Math.exp(-delta * 0.0025), event.clientX, event.clientY);
    };

    let pinch: { distance: number; zoom: number } | null = null;
    const touchDistance = (touches: TouchList) =>
      Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);

    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length === 2) {
        pinch = { distance: touchDistance(event.touches), zoom: zoomRef.current };
      }
    };
    const onTouchMove = (event: TouchEvent) => {
      if (event.touches.length !== 2 || !pinch || pinch.distance === 0) return;
      event.preventDefault();
      const midX = (event.touches[0].clientX + event.touches[1].clientX) / 2;
      const midY = (event.touches[0].clientY + event.touches[1].clientY) / 2;
      applyZoom(pinch.zoom * (touchDistance(event.touches) / pinch.distance), midX, midY);
    };
    const onTouchEnd = (event: TouchEvent) => {
      if (event.touches.length < 2) pinch = null;
    };

    scroller.addEventListener('wheel', onWheel, { passive: false });
    scroller.addEventListener('touchstart', onTouchStart, { passive: true });
    scroller.addEventListener('touchmove', onTouchMove, { passive: false });
    scroller.addEventListener('touchend', onTouchEnd);
    return () => {
      scroller.removeEventListener('wheel', onWheel);
      scroller.removeEventListener('touchstart', onTouchStart);
      scroller.removeEventListener('touchmove', onTouchMove);
      scroller.removeEventListener('touchend', onTouchEnd);
    };
  }, [open, applyZoom, scrollEl]);

  const download = async () => {
    const response = await fetch(downloadSrc);
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const onDoubleClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    applyZoom(zoomRef.current > 1.05 ? MIN_ZOOM : ZOOM_STEP, event.clientX, event.clientY);
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || zoomRef.current <= 1) return;
    const scroller = scrollerRef.current;
    if (!scroller) return;
    dragRef.current = {
      x: event.clientX,
      y: event.clientY,
      left: scroller.scrollLeft,
      top: scroller.scrollTop
    };
    setGrabbing(true);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const scroller = scrollerRef.current;
    if (!drag || !scroller) return;
    scroller.scrollLeft = drag.left - (event.clientX - drag.x);
    scroller.scrollTop = drag.top - (event.clientY - drag.y);
  };

  const endDrag = () => {
    dragRef.current = null;
    setGrabbing(false);
  };

  const cursor = grabbing ? 'cursor-grabbing' : zoom > 1 ? 'cursor-grab' : 'cursor-zoom-in';
  const frameWidth = fit.width;
  const pageCssHeight = fit.pageHeight * zoom;
  const pageCssWidth = frameWidth * zoom;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPortal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[1000] bg-[#717171] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 sm:bg-black/55" />
        <div
          data-script-shell
          className="fixed inset-0 z-[1010] flex items-start justify-center px-4 pt-[68px] sm:items-stretch sm:p-0"
        >
          <DialogPrimitive.Content
            aria-describedby={undefined}
            className="relative h-auto w-full font-sans outline-none sm:h-svh sm:w-auto"
            style={{
              width: frameWidth > 0 ? frameWidth : undefined,
              height: fit.narrow && fit.frameHeight > 0 ? fit.frameHeight : undefined
            }}
          >
            <DialogTitle className="sr-only">{title}</DialogTitle>
            <DialogClose className="fixed left-4 top-3 z-[1020] rounded-full bg-white/15 p-2.5 ring-1 ring-white/10 backdrop-blur-sm transition-colors hover:bg-white/30 sm:left-6 sm:top-6">
              <Cross2Icon className="h-5 w-5 text-white" />
              <span className="sr-only">Close</span>
            </DialogClose>

            <div
              ref={setScroller}
              role="region"
              aria-label={title}
              tabIndex={0}
              onDoubleClick={onDoubleClick}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              className={`h-full w-full select-none overflow-auto overscroll-contain outline-none [scrollbar-color:rgba(255,255,255,0.45)_transparent] [scrollbar-width:thin] ${cursor}`}
              style={{ touchAction: 'pan-x pan-y' }}
            >
              {pageCssHeight > 0 ? (
                <div className="flex flex-col" style={{ width: pageCssWidth, gap: PAGE_GAP * zoom, paddingBottom: PAGE_GAP * zoom }}>
                  {pages.map((src, index) => (
                    <img
                      key={src}
                      src={src}
                      alt={`${title}, page ${index + 1}`}
                      width={pageWidth}
                      height={pageHeight}
                      draggable={false}
                      loading={index < 2 ? 'eager' : 'lazy'}
                      decoding="async"
                      className="block bg-white"
                      style={{ width: pageCssWidth, height: pageCssHeight }}
                    />
                  ))}
                </div>
              ) : null}
            </div>

            <button
              type="button"
              onClick={() => {
                void download();
              }}
              aria-label={`Download ${title}`}
              title="Download"
              className="group fixed right-4 top-4 z-[1020] flex h-8 w-8 cursor-pointer items-center justify-center text-white sm:absolute sm:right-auto sm:top-3 sm:left-[calc(100%+12px)]"
            >
              <span className="pointer-events-none flex h-full w-full items-center justify-center rounded-md bg-white/15 ring-1 ring-white/10 backdrop-blur-sm transition-colors group-hover:bg-white/30">
                <DownloadIcon className="h-4 w-4" />
              </span>
            </button>
          </DialogPrimitive.Content>
        </div>
      </DialogPortal>
    </Dialog>
  );
};

export default ScriptViewer;
