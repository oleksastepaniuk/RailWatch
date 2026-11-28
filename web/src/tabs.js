/**
 * Tabs for a section whose panels are ordinary blocks in the page. Without
 * JavaScript every panel stays visible, one after another. A link to a panel,
 * or to anything inside one, opens that panel.
 */
export function initSectionTabs(list = document.querySelector('#method-tabs')) {
  if (!list) return;
  const tabs = [...list.querySelectorAll('[role="tab"]')];
  const panels = tabs.map((tab) => document.getElementById(tab.getAttribute('aria-controls')));
  const select = (index) => {
    tabs.forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
    });
    panels.forEach((panel, i) => { panel.hidden = i !== index; });
  };
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => {
      select(index);
      window.history.replaceState(null, '', `#${panels[index].id}`);
    });
    tab.addEventListener('keydown', (event) => {
      const move = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : move ? (index + move + tabs.length) % tabs.length : null;
      if (next === null) return;
      event.preventDefault();
      select(next);
      tabs[next].focus();
    });
  });

  const follow = () => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    const target = id ? document.getElementById(id) : null;
    const index = target ? panels.findIndex((panel) => panel === target || panel.contains(target)) : -1;
    if (index < 0) return false;
    select(index);
    // A link to the panel itself lands on the tabs, so the reader sees which one opened.
    requestAnimationFrame(() => (target === panels[index] ? list : target).scrollIntoView({ block: 'start' }));
    return true;
  };
  if (!follow()) select(0);
  window.addEventListener('hashchange', follow);
}

/**
 * A long panel shown one step at a time. Every element inside `[data-stepper]`
 * with a `data-step-label` becomes a step, with numbered buttons and
 * previous/next above. Without JavaScript all steps stay visible.
 */
export function initSteppers(root = document) {
  root.querySelectorAll('[data-stepper]').forEach((host) => {
    const slides = [...host.querySelectorAll('[data-step-label]')];
    if (slides.length < 2) return;
    host.classList.add('is-stepped');
    const nav = document.createElement('div');
    nav.className = 'stepper-nav';
    nav.setAttribute('role', 'group');
    nav.setAttribute('aria-label', host.dataset.stepper || 'Steps');
    const buttons = slides.map((slide, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'stepper-dot';
      button.innerHTML = `<b>${i + 1}</b><span></span>`;
      button.querySelector('span').textContent = slide.dataset.stepLabel;
      button.addEventListener('click', () => show(i, true));
      return button;
    });
    const prev = document.createElement('button');
    prev.type = 'button';
    prev.className = 'stepper-arrow';
    prev.setAttribute('aria-label', 'Previous step');
    prev.textContent = '←';
    const next = document.createElement('button');
    next.type = 'button';
    next.className = 'stepper-arrow is-next';
    prev.addEventListener('click', () => show(current - 1, true));
    next.addEventListener('click', () => show(current + 1, true));
    const list = document.createElement('div');
    list.className = 'stepper-list';
    list.append(...buttons);
    nav.append(list);
    if (!host.hasAttribute('data-stepper-no-arrows')) nav.append(prev, next);
    // The buttons go just before the first step, so anything above the steps stays in view.
    if (host.tagName === 'OL' || host.tagName === 'UL') host.before(nav);
    else {
      let top = slides[0];
      while (top.parentElement !== host) top = top.parentElement;
      top.before(nav);
    }

    let current = 0;
    function show(index, focus) {
      current = Math.max(0, Math.min(slides.length - 1, index));
      slides.forEach((slide, i) => { slide.hidden = i !== current; });
      buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === current)));
      prev.disabled = current === 0;
      next.disabled = current === slides.length - 1;
      next.textContent = current < slides.length - 1 ? `Next: ${slides[current + 1].dataset.stepLabel} →` : 'Last step';
      if (focus) {
        const top = nav.getBoundingClientRect().top;
        if (top < 70 || top > window.innerHeight * 0.6) nav.scrollIntoView({ block: 'start', behavior: 'smooth' });
        window.dispatchEvent(new Event('resize'));
      }
    }
    nav.addEventListener('keydown', (event) => {
      const move = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!move) return;
      event.preventDefault();
      show(current + move, true);
      buttons[current].focus();
    });
    show(0, false);
  });
}
