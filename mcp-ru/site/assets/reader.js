document.documentElement.classList.add('js');

const menu = document.querySelector('.menu');
const sidebar = document.getElementById('chapters');
menu.addEventListener('click', () => {
  menu.setAttribute('aria-expanded', String(sidebar.classList.toggle('open')));
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && sidebar.classList.contains('open')) {
    sidebar.classList.remove('open');
    menu.setAttribute('aria-expanded', 'false');
    menu.focus();
  }
});

const filter = document.querySelector('[data-filter]');
filter.addEventListener('input', () => {
  const tokens = filter.value.trim().toLocaleLowerCase('ru').replaceAll('ё', 'е').split(/\s+/);
  let count = 0;
  for (const group of sidebar.querySelectorAll('.nav-group')) {
    for (const link of group.querySelectorAll('a')) {
      const title = link.textContent.toLocaleLowerCase('ru').replaceAll('ё', 'е');
      link.hidden = !tokens.every((token) => title.includes(token));
      if (!link.hidden) count++;
    }
    group.hidden = !group.querySelector('a:not([hidden])');
  }
  sidebar.querySelector('[data-no-results]').hidden = count > 0;
});

const tabLinks = [...document.querySelectorAll('[data-language]')];
const panels = [...document.querySelectorAll('[data-panel]')];
function showLanguage(key) {
  for (const panel of panels) panel.hidden = panel.dataset.panel !== key;
  for (const link of tabLinks) {
    if (link.dataset.language === key) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  }
}
function selectFromHash() {
  const anchor = document.getElementById(decodeURIComponent(location.hash.slice(1)));
  const panel = anchor?.closest('[data-panel]');
  if (panel) {
    const wasHidden = panel.hidden;
    showLanguage(panel.dataset.panel);
    if (wasHidden) anchor.scrollIntoView();
  } else if (panels.length && !panels.some((item) => item.dataset.panel === 'python' && !item.hidden)
      && !panels.some((item) => !item.hidden)) {
    showLanguage(panels[0].dataset.panel);
  }
  return Boolean(panel);
}
if (panels.length) {
  if (!selectFromHash()) showLanguage(panels[0].dataset.panel);
  window.addEventListener('hashchange', selectFromHash);
  for (const link of tabLinks) {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      showLanguage(link.dataset.language);
      history.replaceState(null, '', link.hash);
    });
  }
}

for (const table of document.querySelectorAll('.article table')) {
  const wrap = document.createElement('div');
  wrap.className = 'table-wrap';
  table.before(wrap);
  wrap.append(table);
}
for (const pre of document.querySelectorAll('.article pre')) {
  const code = pre.querySelector('code');
  if (!code) continue;
  const wrap = document.createElement('div');
  const bar = document.createElement('div');
  const label = document.createElement('span');
  const copy = document.createElement('button');
  wrap.className = 'code-block';
  bar.className = 'code-bar';
  label.textContent = code.className.replace(/^language-/, '') || 'Пример';
  copy.type = 'button';
  copy.textContent = 'Копировать';
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(code.textContent);
      copy.textContent = 'Скопировано';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(code);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      copy.textContent = document.execCommand('copy') ? 'Скопировано' : 'Выделено';
    }
    window.setTimeout(() => { copy.textContent = 'Копировать'; }, 1400);
  });
  bar.append(label, copy);
  pre.before(wrap);
  wrap.append(bar, pre);
}
