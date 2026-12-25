"""Build the offline edition from the translated Markdown."""
from collections import Counter
from html import escape
from pathlib import Path
from urllib.parse import urlsplit
import re

from markdown_it import MarkdownIt

ROOT = Path(__file__).resolve().parent
SITE = ROOT / 'site'
EDITION = '2026-07-28'
MD = MarkdownIt('commonmark').enable('table')
SOURCES = (ROOT / 'sources.txt').read_text().splitlines()
NAMES = [
    'Что такое MCP?', 'Обзор архитектуры', 'Серверы MCP', 'Клиенты MCP',
    'Версии протокола', 'Подключение локального сервера',
    'Подключение удалённого сервера', 'Разработка с навыками агентов',
    'Создание MCP-сервера', 'Создание MCP-клиента',
]
GROUPS = [('Введение', 0, 1), ('Как устроен MCP', 1, 5), ('Практика', 5, 10)]
FILES = sorted((ROOT / 'ru').glob('*.md'))
assert len(SOURCES) == len(FILES) == len(NAMES)
ROUTES = {url.removesuffix('.md'): file.stem for url, file in zip(SOURCES, FILES)}
TAB = re.compile(r'^> \[tab\] (.+)$')
CALLOUT = re.compile(r'^((?:> ?)+)\[(?:card|accordion)\] (.+)$')
NOTES = {'NOTE': 'Примечание', 'WARNING': 'Внимание', 'TIP': 'Совет'}


def slug(value):
    value = value.lower().replace('&', ' ')
    return re.sub(r'[^\w\-\s]', '', value).strip().replace(' ', '-')


def headings(tokens):
    return [(token, tokens[i + 1]) for i, token in enumerate(tokens) if token.type == 'heading_open']


def inline_text(token):
    return ''.join(t.content for t in token.children or [] if t.type != 'html_inline')


def parts(text):
    """Split Mintlify's quoted language examples into individual sections."""
    lines = text.splitlines()
    result = []
    pos = 0
    while pos < len(lines):
        start = pos
        label = TAB.match(lines[pos])
        if label:
            pos += 1
            start = pos
            while pos < len(lines) and lines[pos].startswith('>') and not TAB.match(lines[pos]):
                pos += 1
            result.append((label[1], '\n'.join(line.removeprefix('>').removeprefix(' ') for line in lines[start:pos])))
        else:
            while pos < len(lines) and not TAB.match(lines[pos]):
                pos += 1
            chunk = '\n'.join(lines[start:pos])
            if chunk.strip():
                result.append((None, chunk))
    return result


def display_markdown(text):
    result = []
    for line in text.splitlines():
        # Mintlify markers occur outside examples. Leave the literal source files intact.
        for marker, label in NOTES.items():
            line = re.sub(r'^(> (?:> )?)\[!'+marker+r'\]$', r'\1**'+label+'**', line)
        m = CALLOUT.match(line)
        if m:
            line = m[1] + ('#### ' if '[accordion]' in line else '') + m[2]
        result.append(line)
    return '\n'.join(result)


def image_markup(url, description, source):
    name = Path(urlsplit(url).path).stem
    if name == 'mcp-simple-diagram':
        return (
            '<span class="intro-diagram" role="img" aria-label="ИИ-приложения обмениваются данными '
            'и вызывают внешние инструменты через MCP">'
            '<span>ИИ-приложения<br><small>Чаты, IDE и агенты</small></span><b>↔</b>'
            '<span class="protocol">MCP</span><b>↔</b>'
            '<span>Внешние системы<br><small>Данные и инструменты</small></span></span>'
        )
    label = description or 'Иллюстрация к примеру'
    return (
        f'<a class="source-image" href="{escape(source, quote=True)}" '
        f'title="{escape(label, quote=True)}">Иллюстрация в оригинале ↗</a>'
    )


def shelf(root, active):
    groups = []
    for label, start, end in GROUPS:
        items = []
        for i in range(start, end):
            current = ' aria-current="page"' if i == active else ''
            href = root+'chapters/'+FILES[i].stem+'.html'
            items.append(f'<a href="{href}"{current}><span class="num">{i+1:02}</span>{escape(NAMES[i])}</a>')
        groups.append(f'<div class="nav-group"><p>{label}</p>{"".join(items)}</div>')
    return ''.join(groups)


def layout(title, main, *, root='', active=None, toc=''):
    return f'''<!doctype html>
<html lang="ru"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{escape(title)} · MCP на русском</title>
<link rel="stylesheet" href="{root}assets/style.css">
<script defer src="{root}assets/reader.js"></script>
</head><body>
<a class="skip" href="#main">К содержанию</a>
<header class="top"><a class="brand" href="{root}index.html"><span class="mark" aria-hidden="true">M</span><strong>MCP</strong><span>на русском</span></a>
<span class="edition">Редакция {EDITION}</span><button class="menu" type="button" aria-controls="chapters" aria-expanded="false">Главы</button></header>
<div class="layout">
<aside class="sidebar" id="chapters"><nav aria-label="Главы">
<label class="filter"><span>Найти главу</span><input type="search" placeholder="Например, версии" data-filter></label>
<p class="no-results" data-no-results hidden>Главы не найдены.</p>{shelf(root, active)}
</nav></aside>
<main id="main">{main}</main>
{toc}
</div></body></html>'''


def render_chapter(index, path):
    original = '\n'.join((ROOT/'original'/path.name).read_text().splitlines()[12:])
    en = parts(original)
    ru = parts(path.read_text())
    assert [a for a, _ in en] == [a for a, _ in ru], path
    counters = Counter()
    sections = []
    on_page = []
    title = ''
    for (lang, text), (_, source) in zip(ru, en):
        tokens = MD.parse(display_markdown(text))
        russian = headings(tokens)
        english = headings(MD.parse(display_markdown(source)))
        assert len(russian) == len(english) + (1 if (lang, text) == ru[-1] else 0), (path, lang, len(russian), len(english))
        for j, (h, child) in enumerate(russian):
            label = inline_text(child)
            if h.tag == 'h1':
                title = label
                child.children = []
                h.hidden = True
                tokens[tokens.index(child) + 1].hidden = True
                continue
            anchor = slug(inline_text(english[j][1])) if j < len(english) else 'questions'
            counters[anchor] += 1
            if counters[anchor] > 1:
                anchor += '-' + str(counters[anchor])
            h.attrSet('id', anchor)
            if not lang and (h.tag in ('h2', 'h3') or anchor == 'questions'):
                on_page.append((anchor, label, h.tag))
        for token in tokens:
            for child in token.children or []:
                if child.type == 'link_open':
                    href = child.attrGet('href')
                    base, sep, fragment = href.partition('#')
                    route = ROUTES.get(base.removesuffix('.md'))
                    if route:
                        child.attrSet('href', route+'.html'+sep+fragment)
                elif child.type == 'image':
                    src = child.attrGet('src')
                    child.type = 'html_inline'
                    child.content = image_markup(src, inline_text(child), SOURCES[index].removesuffix('.md'))
        rendered = MD.renderer.render(tokens, MD.options, {})
        diagram = SITE / 'assets' / f'diagram-{index+1}.png'
        if diagram.exists():
            rendered = re.sub(
                r'<pre><code class="language-mermaid">.*?</code></pre>',
                lambda match: (
                    f'<figure class="diagram"><img src="../assets/{diagram.name}" '
                    f'alt="Диаграмма из главы «{escape(NAMES[index], quote=True)}»">'
                    f'<details><summary>Исходный код схемы</summary>{match[0]}</details></figure>'
                ),
                rendered, flags=re.DOTALL,
            )
        sections.append((lang, rendered))
    return title, sections, on_page


def chapter_html(index, title, sections, on_page, file):
    panels = []
    buttons = []
    for lang, content in sections:
        if lang:
            key = slug(lang) if lang != 'C#' else 'csharp'
            buttons.append(f'<a href="#lang-{key}" data-language="{key}">{escape(lang)}</a>')
            panels.append(f'<section class="language" id="lang-{key}" data-panel="{key}"><h2 class="language-title">{escape(lang)}</h2>{content}</section>')
    article = []
    inserted = False
    for lang, content in sections:
        if lang and not inserted:
            article += ['<nav class="tabs" aria-label="Языки программирования">', *buttons, '</nav><div class="panels">', *panels, '</div>']
            inserted = True
        elif not lang:
            article.append(content)
    links = ''.join(f'<a class="{level}" href="#{anchor}">{escape(label)}</a>' for anchor,label,level in on_page)
    toc = f'<aside class="toc"><nav aria-label="На этой странице"><p>На этой странице</p>{links}</nav></aside>'
    adjacent = []
    for position, label in [(index - 1, '← Предыдущая глава'), (index + 1, 'Следующая глава →')]:
        if 0 <= position < len(NAMES):
            adjacent.append(f'<a href="{FILES[position].stem}.html"><small>{label}</small>{NAMES[position]}</a>')
    main = f'''
<header class="chapter-head">
<p class="crumb"><a href="../index.html">Содержание</a><span aria-hidden="true">/</span>Глава {index+1:02}</p>
<h1>{escape(title)}</h1>
<div class="source-links"><a href="{SOURCES[index].removesuffix('.md')}">Оригинал ↗</a>
<a href="../../ru/{file.name}" download>Перевод .md</a><a href="../../original/{file.name}" download>Оригинал .md</a></div>
</header><details class="mobile-toc"><summary>На этой странице</summary>{links}</details><article class="article">{''.join(article)}</article>
<nav class="pagination" aria-label="Соседние главы">{''.join(adjacent)}</nav>
<footer>Перевод документации Model Context Protocol · <a href="../index.html#sources">Об источниках</a></footer>
'''
    return layout(title, main, root='../', active=index, toc=toc)


def main():
    (SITE/'chapters').mkdir(parents=True, exist_ok=True)
    (SITE/'assets').mkdir(parents=True, exist_ok=True)
    items = []
    for i, file in enumerate(FILES):
        title, sections, on_page = render_chapter(i, file)
        out = chapter_html(i, title, sections, on_page, file)
        (SITE/'chapters'/f'{file.stem}.html').write_text(out)
        items.append(f'<a class="chapter-item" href="chapters/{file.stem}.html"><span class="num">{i+1:02}</span><span>{escape(NAMES[i])}</span><span aria-hidden="true">↗</span></a>')
    start = f'''<header class="intro"><p class="crumb">Model Context Protocol · {EDITION}</p>
<h1>Документация MCP<br>на русском</h1>
<p>Десять глав о протоколе подключения ИИ-приложений к инструментам и данным. От базовых понятий до разработки собственного сервера и клиента.</p>
<a class="primary" href="chapters/{FILES[0].stem}.html">Начать читать <span aria-hidden="true">→</span></a></header>
<section class="chapter-list"><h2>Содержание</h2>{''.join(items)}</section>
<footer id="sources"><strong>Об источниках</strong>
<p>Неофициальный русский перевод материалов проекта <a href="https://modelcontextprotocol.io/">Model Context Protocol</a>. Текст переведён и отредактирован, к главам добавлены вопросы для самопроверки. Лицензия на документацию <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Примеры кода сохранены на условиях исходного проекта.</p>
<a href="../LICENSE-upstream.txt">Лицензия исходного проекта</a></footer>'''
    (SITE/'index.html').write_text(layout('Содержание', start))


if __name__ == '__main__':
    main()
