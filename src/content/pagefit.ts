/**
 * Makes room for the sidebar by narrowing the page instead of covering it.
 *
 * Ordinary pages flow into a right margin on <html>. Many sites (web apps, docs
 * sites) instead put their whole layout in a `position: fixed` shell, or pin
 * headers and buttons to the right edge; a margin doesn't move those, so each
 * fixed element that reaches the right edge is pulled in by the sidebar's width.
 * Every inline style we touch is remembered and put back when the sidebar closes.
 */

interface Saved {
  el: HTMLElement;
  prop: string;
  value: string;
  priority: string;
}

export class PageFit {
  private saved: Saved[] = [];
  private active = false;
  private observer: MutationObserver | null = null;
  private timer: number | undefined;

  constructor(
    private readonly width: number,
    /** Elements that belong to the extension and must never be moved. */
    private readonly isOwn: (el: Element) => boolean,
  ) {}

  get isActive(): boolean {
    return this.active;
  }

  /** Pushes the page aside (or re-measures it after a resize or page change). */
  apply(): void {
    this.stopObserving();
    this.restore();
    this.active = true;
    this.set(document.documentElement, 'margin-right', `${this.width}px`);
    const vw = window.innerWidth;
    const edge = vw - this.width;
    for (const el of this.fixedElements()) {
      const r = el.getBoundingClientRect();
      // Only what reaches into the strip the sidebar covers.
      if (r.width < 1 || r.height < 1 || r.right <= edge + 1) continue;
      const want = r.right - this.width;
      const s = getComputedStyle(el);
      // Anchored to the right (`inset: 0` shells, buttons in the corner): move the anchor.
      // Keep it if the element got narrower, or moved over whole and is still on screen.
      this.set(el, 'right', `${(parseFloat(s.right) || 0) + this.width}px`);
      const n = el.getBoundingClientRect();
      if (Math.abs(n.right - want) <= 1 && (Math.abs(n.left - r.left) <= 1 || n.left >= 0)) continue;
      this.undo(1);
      // Full-width bars sized with width: 100% / 100vw: make them narrower.
      if (r.right < vw - 1 || r.left >= edge) continue;
      const w = `${r.width - this.width}px`;
      this.set(el, 'width', w);
      this.set(el, 'max-width', w);
      if (Math.abs(el.getBoundingClientRect().right - want) > 1) this.undo(2);
    }
    this.observe();
  }

  /** Puts the page back exactly as it was. */
  remove(): void {
    this.stopObserving();
    this.restore();
    this.active = false;
  }

  private set(el: HTMLElement, prop: string, value: string): void {
    this.saved.push({ el, prop, value: el.style.getPropertyValue(prop), priority: el.style.getPropertyPriority(prop) });
    el.style.setProperty(prop, value, 'important');
  }

  private undo(count: number): void {
    const last = this.saved.splice(this.saved.length - count, count);
    for (const { el, prop, value, priority } of last.reverse()) {
      if (value) el.style.setProperty(prop, value, priority);
      else el.style.removeProperty(prop);
      if (el.getAttribute('style') === '') el.removeAttribute('style');
    }
  }

  private restore(): void {
    this.undo(this.saved.length);
  }

  private *fixedElements(): Generator<HTMLElement> {
    const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_ELEMENT, {
      acceptNode: (n) => (this.isOwn(n as Element) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!(n instanceof HTMLElement)) continue;
      // Fixed elements inside a fixed shell are still placed against the window,
      // so each one that reaches the right edge is handled on its own.
      if (getComputedStyle(n).position === 'fixed') yield n;
    }
  }

  /** Pages that add or reveal fixed elements later (menus, single-page apps) are re-measured. */
  private observe(): void {
    if (typeof MutationObserver === 'undefined') return;
    this.observer = new MutationObserver((records) => {
      if (records.every((r) => this.isOwn(r.target as Element))) return;
      window.clearTimeout(this.timer);
      this.timer = window.setTimeout(() => {
        if (this.active) this.apply();
      }, 300);
    });
    this.observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'hidden', 'open'],
    });
  }

  private stopObserving(): void {
    this.observer?.disconnect();
    this.observer = null;
    window.clearTimeout(this.timer);
  }
}
