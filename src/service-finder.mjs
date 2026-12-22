const STORAGE_KEY = 'vedzora:service-shortlist:v1';
const SERVICE_PATH = /^\/services\/[a-z0-9-]+\/(?:index\.html)?$/;
const textLimit = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
export function validateIndex(value) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 20) throw new Error('Invalid service index');
  const seen = new Set();
  return value.map(entry => {
    if (!entry || typeof entry !== 'object') throw new Error('Invalid service entry');
    const id = textLimit(entry.id, 50), title = textLimit(entry.title, 100);
    const description = textLimit(entry.description, 350), terms = textLimit(entry.terms, 300);
    const path = textLimit(entry.path, 120);
    if (!/^[a-z0-9-]+$/.test(id) || seen.has(id) || !title || !description ||
        !SERVICE_PATH.test(path) || path.split('/')[2] !== id) throw new Error('Invalid service entry');
    seen.add(id);
    return {id, title, description, terms, path};
  });
}
const tokenize = (value) => (textLimit(value, 100).toLowerCase().normalize('NFKD').match(/[\p{L}\p{N}]+/gu) || []);
export function searchServices(entries, query) {
  const terms = tokenize(query);
  return terms.length ? entries.filter(entry => {
    const corpus = [entry.title, entry.description, entry.terms].join(' ').toLowerCase().normalize('NFKD');
    return terms.every(term => corpus.includes(term));
  }) : entries;
}
export function readShortlist(storage) {
  try {
    const value = JSON.parse(storage?.getItem(STORAGE_KEY) ?? '[]');
    return new Set(Array.isArray(value) ? value.slice(0, 20).filter(id => typeof id === 'string' && /^[a-z0-9-]{1,50}$/.test(id)) : []);
  } catch { return new Set(); }
}
export function writeShortlist(storage, ids) {
  try {
    if (!storage) return false;
    storage.setItem(STORAGE_KEY, JSON.stringify([...ids]));
    return true;
  } catch { return false; }
}
export async function loadServiceIndex(fetcher, signal) {
  const response = await fetcher('/service-index.json', {headers:{Accept:'application/json'}, signal});
  if (!response.ok) {
    const error = new Error('Service index unavailable'); error.status = response.status; throw error;
  }
  return validateIndex(await response.json());
}
function heartIcon(document) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  svg.setAttribute('focusable','false');
  const path = document.createElementNS(ns,'path');
  path.setAttribute('d','M12 21s-8-4.5-8-11a4.5 4.5 0 0 1 8-2.75A4.5 4.5 0 0 1 20 10c0 6.5-8 11-8 11Z');
  svg.append(path);
  return svg;
}
export function initClearDialog(finder, browser, saved, onClear, fallbackFocus) {
  const trigger = finder.querySelector('#finder-clear');
  const dialog = finder.querySelector('#finder-clear-dialog');
  const cancel = finder.querySelector('#finder-clear-cancel');
  const confirm = finder.querySelector('#finder-clear-confirm');
  const hold = finder.querySelector('#finder-clear-hold');
  const hint = finder.querySelector('#finder-hold-hint');
  if (!trigger || !dialog || !cancel || !confirm || !hold || !hint || typeof dialog.showModal !== 'function') return () => {};
  let timer;
  const refresh = () => { trigger.hidden = saved.size < 2; };
  const release = () => {
    if (timer !== undefined) browser.clearTimeout(timer);
    timer = undefined;
    hold.removeAttribute('data-holding');
    hint.textContent = 'Optional: hold for one second, or use Clear all.';
  };
  const clear = () => {
    release();
    if (!dialog.open) return;
    dialog.close();
    onClear();
  };
  trigger.addEventListener('click', () => {
    if (saved.size < 2 || dialog.open) return;
    dialog.showModal();
    cancel.focus();
  });
  cancel.addEventListener('click', () => dialog.close());
  confirm.addEventListener('click',clear);
  hold.addEventListener('pointerdown',event => {
    if (!event.isPrimary || event.button !== 0 || !dialog.open) return;
    release();
    hold.setAttribute('data-holding','');
    hint.textContent = 'Keep holding to clear the shortlist.';
    timer = browser.setTimeout(clear,1000);
  });
  for (const name of ['pointerup','pointercancel','pointerleave','blur']) hold.addEventListener(name,release);
  // A keyboard/AT click on this optional affordance is an ordinary confirmation.
  hold.addEventListener('click',event => { if (event.detail === 0) clear(); });
  dialog.addEventListener('cancel',release);
  dialog.addEventListener('close',() => {
    release();
    (trigger.hidden ? fallbackFocus : trigger).focus();
  });
  refresh();
  return refresh;
}

export function initFinder(document, browser) {
  const finder = document.querySelector('#service-finder');
  if (!finder) return;
  const form = finder.querySelector('form');
  const input = finder.querySelector('input');
  const button = finder.querySelector('button[type="submit"]');
  const shortlist = finder.querySelector('#finder-shortlist');
  const feedback = finder.querySelector('[role="status"]');
  const results = finder.querySelector('.finder-results');
  const list = finder.querySelector('.finder-list');
  const skeleton = finder.querySelector('.finder-skeleton');
  if (![form,input,button,shortlist,feedback,results,list,skeleton].every(Boolean)) return;
  let storage;
  try { storage = browser.localStorage; } catch { /* Storage is optional. */ }
  const saved = readShortlist(storage);
  let index, pending = false, savedMode = false;
  let refreshClear = () => {};
  const setFeedback = (message,state='neutral') => { feedback.setAttribute('data-feedback',state); feedback.textContent = message; };
  const updateCount = () => { shortlist.textContent = 'Saved services (' + saved.size + ')'; refreshClear(); };
  const markSaved = (button, label, id) => {
    const selected = saved.has(id);
    button.setAttribute('aria-pressed', String(selected));
    label.textContent = selected ? 'Saved' : 'Save';
    return selected;
  };
  const renderList = (found) => {
    list.replaceChildren(...found.map(entry => {
      const row = document.createElement('li');
      const anchor = document.createElement('a');
      anchor.href = entry.path;
      anchor.textContent = entry.title;
      const summary = document.createElement('p');
      summary.textContent = entry.description;
      const details = document.createElement('div');
      details.append(anchor, summary);
      const save = document.createElement('button');
      save.type = 'button';
      save.className = 'finder-save';
      save.setAttribute('aria-label','Save ' + entry.title + ' to shortlist');
      const label = document.createElement('span');
      label.setAttribute('aria-hidden','true');
      save.append(heartIcon(document),label);
      markSaved(save,label,entry.id);
      save.addEventListener('click', () => {
        if (saved.has(entry.id)) saved.delete(entry.id); else saved.add(entry.id);
        const selected = markSaved(save,label,entry.id);
        const persisted = writeShortlist(storage,saved);
        updateCount();
        if (savedMode && !selected) { renderList(index.filter(item => saved.has(item.id))); shortlist.focus(); }
        setFeedback((selected ? entry.title + ' saved to your shortlist.' : entry.title + ' removed from your shortlist.') +
          (persisted ? '' : ' This change is only kept on this page.'),persisted?'success':'caution');
      });
      row.append(details,save);
      return row;
    }));
  };
  const runSearch = async (onlySaved = false) => {
    if (pending) return;
    savedMode = onlySaved;
    const action = onlySaved ? shortlist : button;
    if (!index) {
      pending = true;
      const controller = new browser.AbortController();
      const timeout = browser.setTimeout(() => controller.abort(), 8000);
      action.textContent = 'Loading…';
      const shouldRestore = document.activeElement === action;
      button.disabled = true;
      shortlist.disabled = true;
      results.setAttribute('aria-busy','true');
      skeleton.hidden = false;
      setFeedback('Loading service search.','busy');
      try { index = await loadServiceIndex(browser.fetch.bind(browser),controller.signal); }
      catch (error) {
        setFeedback(error.status === 429 ? 'Search is temporarily rate limited. Please try later or use Browse all services below.' : 'Search is unavailable. Use Browse all services below, or try again.','caution');
        return;
      } finally {
        browser.clearTimeout(timeout);
        pending = false;
        button.textContent = 'Find services';
        button.disabled = false;
        shortlist.disabled = false;
        if (shouldRestore && document.activeElement === document.body) action.focus();
        updateCount();
        results.removeAttribute('aria-busy');
        skeleton.hidden = true;
      }
    }
    const found = onlySaved ? index.filter(item => saved.has(item.id)) : searchServices(index,input.value);
    renderList(found);
    if (onlySaved) setFeedback(found.length ? `${found.length} saved ${found.length === 1 ? 'service' : 'services'}.` : 'No services saved yet. Find a service to start your shortlist.',found.length?'success':'neutral');
    else if (found.length) setFeedback(found.length + (found.length===1 ? ' service found.' : ' services found.'),'success');
    else setFeedback('No services found. Try a shorter term or browse all services.','caution');
  };
  form.addEventListener('submit', event => {
    event.preventDefault();
    void runSearch();
  });
  refreshClear = initClearDialog(finder,browser,saved,() => {
    saved.clear();
    const persisted = writeShortlist(storage,saved);
    updateCount();
    if (index) renderList(savedMode ? [] : searchServices(index,input.value));
    setFeedback('Saved services cleared.' + (persisted ? '' : ' This change is only kept on this page.'),persisted?'success':'caution');
  },shortlist);
  shortlist.addEventListener('click', () => void runSearch(true));
  updateCount();
  form.hidden = false;
}
if (typeof document !== 'undefined' && typeof window !== 'undefined') initFinder(document,window);
