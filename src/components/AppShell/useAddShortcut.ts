import { useEffect } from 'react';

/** Matches the md breakpoint: the sidebar (not the FAB) is shown from here up. */
export const DESKTOP_QUERY = '(min-width: 768px)';

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) ||
    target.closest('[role="dialog"]') !== null
  );
}

/**
 * `N` opens Add transaction on desktop when focus is not in a field (04-ui-design §3, §8).
 * Ignored with modifier keys, so browser shortcuts like Ctrl+N keep working.
 */
export function useAddShortcut(onAdd: () => void) {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'n' && event.key !== 'N') return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      if (isTypingTarget(event.target)) return;
      if (!window.matchMedia(DESKTOP_QUERY).matches) return;
      event.preventDefault();
      onAdd();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onAdd]);
}
