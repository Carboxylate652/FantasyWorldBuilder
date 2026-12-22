// Small UI toolkit: element builder, icon buttons, menus, dialogs and messages.
// Dialogs replace window.confirm / window.prompt, so questions look and behave
// the same in the desktop app and in a browser.

import { icon } from './icons';

export type Child = Node | string | null | undefined | false;

export const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;

export const h = (tag: string, attrs: Record<string, any> = {}, ...kids: Child[]): HTMLElement => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k.startsWith('aria-') && typeof v === 'boolean') el.setAttribute(k, String(v)); // "false" means something here
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false && v !== null && v !== undefined) el.setAttribute(k, String(v));
  }
  for (const c of kids) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
};

/** An icon-only button; `label` is its accessible name and tooltip, `key` its shortcut. */
export function iconButton(name: string, label: string, onclick: (e: Event) => void, attrs: Record<string, any> = {}, key?: string): HTMLElement {
  const { class: cls, ...rest } = attrs;
  return h('button', { class: `icon-btn ${cls ?? ''}`.trim(), title: key ? `${label} (${key})` : label, 'aria-label': label, onclick, ...rest }, icon(name));
}

/** Rebuild part of the page without losing the focused control, its text selection or the
 *  scroll position. Controls are matched by their `data-f` name. */
export function keepFocus(box: HTMLElement, rebuild: () => void) {
  const a = document.activeElement as HTMLInputElement | null;
  const name = a && box.contains(a) ? a.dataset.f : undefined;
  let sel: [number, number] | null = null;
  try {
    if (name && a!.selectionStart !== null && a!.selectionStart !== undefined) sel = [a!.selectionStart!, a!.selectionEnd!];
  } catch { /* number inputs have no selection */ }
  const scroll = box.scrollTop;
  rebuild();
  box.scrollTop = scroll;
  if (!name) return;
  const b = box.querySelector(`[data-f="${CSS.escape(name)}"]`) as HTMLInputElement | null;
  b?.focus({ preventScroll: true });
  if (b && sel) try { b.setSelectionRange(sel[0], sel[1]); } catch { /* ignore */ }
}

// ------------------------------------------------------------------ messages

let toastTimer: number | undefined;
export function toast(msg: string, err = false) {
  const t = $('#toast');
  if (!t) return;
  t.innerHTML = '';
  t.setAttribute('role', err ? 'alert' : 'status');
  t.append(icon(err ? 'warn' : 'check'), h('span', {}, msg.replace(/^Error: /, '')),
    err ? iconButton('close', 'Dismiss', () => (t.className = '')) : '');
  t.className = err ? 'show err' : 'show';
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (t.className = ''), err ? 9000 : 3500);
}

// ------------------------------------------------------------------ menus and popovers

let openPop: { el: HTMLElement; anchor: HTMLElement; key: string } | null = null;

export function closePopover(refocus = false) {
  if (!openPop) return;
  const { el, key } = openPop;
  openPop = null;
  el.remove();
  const a = document.querySelector(`[data-pop="${key}"]`) as HTMLElement | null;
  a?.setAttribute('aria-expanded', 'false');
  if (refocus) a?.focus();
}

export const popoverOpen = (key: string) => openPop?.key === key;

/** Open (or close) a panel under the button named `key` (its `data-pop`). */
export function togglePopover(key: string, content: HTMLElement, align: 'left' | 'right' = 'left') {
  const was = openPop?.key;
  closePopover();
  if (was === key) return;
  const anchor = document.querySelector(`[data-pop="${key}"]`) as HTMLElement | null;
  if (!anchor) return;
  content.classList.add('popover');
  document.body.append(content);
  const r = anchor.getBoundingClientRect();
  const w = content.offsetWidth;
  const x = align === 'right' ? r.right - w : r.left;
  content.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, x))}px`;
  content.style.top = `${r.bottom + 6}px`;
  content.style.maxHeight = `${window.innerHeight - r.bottom - 18}px`;
  anchor.setAttribute('aria-expanded', 'true');
  openPop = { el: content, anchor, key };
  (content.querySelector('[data-autofocus], button:not(:disabled), input') as HTMLElement | null)?.focus();
}

document.addEventListener('pointerdown', (e) => {
  if (!openPop) return;
  const t = e.target as HTMLElement;
  if (openPop.el.contains(t) || t.closest?.(`[data-pop="${openPop.key}"]`)) return;
  closePopover();
}, true);
document.addEventListener('keydown', (e) => {
  if (!openPop) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePopover(true); return; }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  if ((e.target as HTMLElement).tagName === 'INPUT') return;
  const items = [...openPop.el.querySelectorAll('button:not(:disabled)')] as HTMLElement[];
  if (!items.length) return;
  e.preventDefault();
  const i = items.indexOf(document.activeElement as HTMLElement);
  items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
}, true);

export type MenuItem = { label: string; icon?: string; key?: string; note?: string; disabled?: boolean; danger?: boolean; run: () => void } | '-';

export function menu(items: MenuItem[]): HTMLElement {
  return h('div', { class: 'menu' }, ...items.map((it) => it === '-' ? h('hr') : h('button', { disabled: it.disabled, class: it.danger ? 'danger' : '', onclick: () => { closePopover(); it.run(); } },
    it.icon ? icon(it.icon) : h('span', { class: 'icon' }), h('span', { class: 'm-label' }, it.label, it.note ? h('small', {}, it.note) : null), it.key ? h('kbd', {}, it.key) : null)));
}

// ------------------------------------------------------------------ dialogs

/** Open a modal dialog (focus stays inside, Escape closes it). */
export function openDialog(title: string, body: Child[], opts: { wide?: boolean; onClose?: () => void; class?: string } = {}): { el: HTMLDialogElement; close: () => void; body: HTMLElement } {
  const content = h('div', { class: 'dlg-body' }, ...body);
  const dlg = h('dialog', { class: `dlg ${opts.wide ? 'wide' : ''} ${opts.class ?? ''}`, 'aria-label': title },
    h('header', {}, h('h2', {}, title), iconButton('close', 'Close', () => dlg.close())), content) as HTMLDialogElement;
  dlg.addEventListener('close', () => { dlg.remove(); opts.onClose?.(); });
  // A click that starts and ends on the backdrop closes the dialog (a text selection that ends there does not).
  let downOutside = false;
  dlg.addEventListener('pointerdown', (e) => { downOutside = e.target === dlg; });
  dlg.addEventListener('click', (e) => { if (e.target === dlg && downOutside) dlg.close(); });
  document.body.append(dlg);
  dlg.showModal();
  return { el: dlg, close: () => dlg.close(), body: content };
}

export const dialogOpen = () => !!document.querySelector('dialog[open]');

/** Ask before something that removes work. Resolves false when dismissed. */
export function askConfirm(title: string, text: string, action: string, danger = true): Promise<boolean> {
  return new Promise((resolve) => {
    let ok = false;
    const d = openDialog(title, [
      h('p', { class: 'pre' }, text),
      h('div', { class: 'actions' },
        h('button', { onclick: () => d.close() }, 'Cancel'),
        h('button', { class: danger ? 'danger solid' : 'primary', onclick: () => { ok = true; d.close(); } }, action)),
    ], { onClose: () => resolve(ok) });
    // Enter must not delete anything by accident: start on Cancel.
    (d.el.querySelector(danger ? '.actions button' : '.actions button:last-child') as HTMLElement).focus();
  });
}

export type AskField = { label: string; value?: string; placeholder?: string; hint?: string; type?: string };

/** Ask for one line of text. Resolves null when dismissed. */
export async function askText(title: string, field: AskField, action = 'OK'): Promise<string | null> {
  return new Promise((resolve) => {
    let out: string | null = null;
    const input = h('input', { type: field.type ?? 'text', value: field.value ?? '', placeholder: field.placeholder ?? '', autocomplete: 'off', spellcheck: 'false' }) as HTMLInputElement;
    const form = h('form', { onsubmit: (e: Event) => { e.preventDefault(); out = input.value; d.close(); } },
      h('label', { class: 'field' }, h('span', {}, field.label), input, field.hint ? h('small', {}, field.hint) : null),
      h('div', { class: 'actions' }, h('button', { type: 'button', onclick: () => d.close() }, 'Cancel'), h('button', { type: 'submit', class: 'primary' }, action)));
    const d = openDialog(title, [form], { onClose: () => resolve(out) });
    input.focus();
    input.select();
  });
}
