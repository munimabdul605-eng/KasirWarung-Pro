// Syncs native :user-invalid CSS validation with ARIA attributes and polite live announcements

let announcerEl: HTMLDivElement | null = null;
let announceTimer: number | undefined;
let announcedField: Element | null = null;

function getAnnouncer(): HTMLDivElement {
  if (!announcerEl) {
    announcerEl = document.createElement('div');
    announcerEl.setAttribute('aria-live', 'polite');
    announcerEl.className = 'visually-hidden';
    document.body.append(announcerEl);
  }
  return announcerEl;
}

function spokenText(node: HTMLElement): string {
  const copy = node.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
  copy.querySelectorAll('[role="img"][aria-label]').forEach((n) => {
    n.replaceWith(`${n.getAttribute('aria-label')}: `);
  });
  return (copy.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function linkError(el: HTMLElement, shown: boolean): void {
  const errorId = el.dataset.error;
  if (!errorId) return;
  const ids = (el.getAttribute('aria-describedby') || '')
    .split(/\s+/)
    .filter((id) => id && id !== errorId);
  if (shown) ids.push(errorId);
  if (ids.length) {
    el.setAttribute('aria-describedby', ids.join(' '));
  } else {
    el.removeAttribute('aria-describedby');
  }
}

export function bindAccessibleValidation(form: HTMLFormElement | null): () => void {
  if (!form) return () => {};

  const announcer = getAnnouncer();
  const flagged = new WeakSet<Element>();
  const announced = new WeakSet<Element>();
  const dirtyState = new WeakMap<Element, { hasInteracted: boolean; hasBlurred: boolean }>();
  const supportsUserInvalid =
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    CSS.supports('selector(:user-invalid)');

  const announceError = (el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement) => {
    const errorId = el.dataset.error;
    if (!errorId) return;
    const errorEl = document.getElementById(errorId);
    if (!errorEl) return;
    const labelEl = el.labels?.[0];
    const label = labelEl ? `${spokenText(labelEl)}: ` : '';
    window.clearTimeout(announceTimer);
    announcer.textContent = '';
    announcedField = el;
    announceTimer = window.setTimeout(() => {
      announcer.textContent = label + spokenText(errorEl);
    }, 500);
  };

  const syncAria = (el: EventTarget | null, announce = false) => {
    if (!(el instanceof HTMLElement)) return;
    if (!el.matches('input, select, textarea')) return;
    const control = el as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

    let invalid = false;
    if (supportsUserInvalid) {
      invalid = control.matches(':user-invalid');
    } else {
      const state = dirtyState.get(control);
      invalid = Boolean(state?.hasInteracted && state?.hasBlurred && !control.validity.valid);
      control.classList.toggle('user-invalid-fallback', invalid);
    }

    if (invalid) {
      if (announce && !announced.has(control)) {
        announceError(control);
        announced.add(control);
      }
      control.setAttribute('aria-invalid', 'true');
      linkError(control, true);
      flagged.add(control);
    } else if (flagged.has(control) || control.getAttribute('aria-invalid') !== 'true') {
      control.setAttribute('aria-invalid', 'false');
      linkError(control, false);
      flagged.delete(control);
      announced.delete(control);
      if (announcedField === control) {
        window.clearTimeout(announceTimer);
        announcer.textContent = '';
      }
    }
  };

  form.querySelectorAll('input, select, textarea').forEach((el) => syncAria(el));

  const onBlur = (e: FocusEvent) => {
    const target = e.target;
    if (target instanceof HTMLElement && !supportsUserInvalid) {
      const st = dirtyState.get(target) || { hasInteracted: false, hasBlurred: false };
      st.hasBlurred = true;
      dirtyState.set(target, st);
    }
    syncAria(target, true);
  };

  const onInput = (e: Event) => {
    const target = e.target;
    if (target instanceof HTMLElement && !supportsUserInvalid) {
      const st = dirtyState.get(target) || { hasInteracted: false, hasBlurred: false };
      st.hasInteracted = true;
      dirtyState.set(target, st);
    }
    if (target instanceof HTMLElement && target.hasAttribute('aria-invalid')) {
      syncAria(target);
    }
  };

  const onChange = (e: Event) => {
    const target = e.target;
    if (target instanceof HTMLElement && !supportsUserInvalid) {
      const st = dirtyState.get(target) || { hasInteracted: false, hasBlurred: false };
      st.hasInteracted = true;
      st.hasBlurred = true;
      dirtyState.set(target, st);
    }
    syncAria(target, true);
  };

  const onInvalid = (e: Event) => {
    const target = e.target;
    if (target instanceof HTMLElement) {
      if (!supportsUserInvalid) {
        dirtyState.set(target, { hasInteracted: true, hasBlurred: true });
      }
      announced.add(target);
      syncAria(target);
    }
  };

  const onReset = () => {
    window.setTimeout(() => {
      [...form.elements].forEach((el) => {
        dirtyState.delete(el);
        el.classList.remove('user-invalid-fallback');
        syncAria(el);
      });
    });
  };

  form.addEventListener('blur', onBlur, true);
  form.addEventListener('input', onInput);
  form.addEventListener('change', onChange, true);
  form.addEventListener('invalid', onInvalid, true);
  form.addEventListener('reset', onReset, true);

  return () => {
    form.removeEventListener('blur', onBlur, true);
    form.removeEventListener('input', onInput);
    form.removeEventListener('change', onChange, true);
    form.removeEventListener('invalid', onInvalid, true);
    form.removeEventListener('reset', onReset, true);
  };
}
