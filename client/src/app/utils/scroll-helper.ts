/**
 * Robust DOM-aware scroll utility for DriveMate India.
 *
 * Replaces fixed setTimeout delays with an element existence check
 * powered by MutationObserver and a fast micro-polling fallback loop.
 *
 * Resolves immediately as soon as the target element is mounted in the DOM,
 * ensuring seamless fragment scrolling even during lazy chunk loading or
 * throttled mobile rendering.
 */

export interface ScrollWhenReadyOptions {
  maxWaitMs?: number;
  pollIntervalMs?: number;
  scrollOptions?: ScrollIntoViewOptions;
}

export function scrollToElementWhenReady(
  elementId: string,
  options: ScrollWhenReadyOptions = {}
): Promise<boolean> {
  const {
    maxWaitMs = 3500,
    pollIntervalMs = 40,
    scrollOptions = { behavior: 'smooth', block: 'start' }
  } = options;

  return new Promise<boolean>((resolve) => {
    // 1. Immediate check: if already mounted in the DOM, scroll immediately
    const immediateEl = document.getElementById(elementId);
    if (immediateEl) {
      immediateEl.scrollIntoView(scrollOptions);
      resolve(true);
      return;
    }

    let observer: MutationObserver | null = null;
    let pollInterval: any = null;
    let safetyTimeout: any = null;
    let isFinished = false;

    const cleanup = () => {
      if (isFinished) return;
      isFinished = true;
      if (observer) {
        observer.disconnect();
        observer = null;
      }
      if (pollInterval) {
        clearInterval(pollInterval);
        pollInterval = null;
      }
      if (safetyTimeout) {
        clearTimeout(safetyTimeout);
        safetyTimeout = null;
      }
    };

    const tryFindAndScroll = (): boolean => {
      const el = document.getElementById(elementId);
      if (el) {
        cleanup();
        // Wait for next animation frame so layout reflow has stabilized
        requestAnimationFrame(() => {
          el.scrollIntoView(scrollOptions);
        });
        resolve(true);
        return true;
      }
      return false;
    };

    // 2. MutationObserver: reacts the microsecond Angular inserts the element into the DOM
    if (typeof MutationObserver !== 'undefined' && document.body) {
      observer = new MutationObserver(() => {
        tryFindAndScroll();
      });

      observer.observe(document.body, {
        childList: true,
        subtree: true
      });
    }

    // 3. Periodic fallback poll in case mutations finish before observer attaches
    pollInterval = setInterval(() => {
      tryFindAndScroll();
    }, pollIntervalMs);

    // 4. Safety timeout cutoff to ensure resources are released if ID never mounts
    safetyTimeout = setTimeout(() => {
      cleanup();
      resolve(false);
    }, maxWaitMs);
  });
}
