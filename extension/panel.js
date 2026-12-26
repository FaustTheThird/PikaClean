// The panel lives entirely in the extension's shadow tree.
(() => {
  'use strict';

  const PC = globalThis.PC ||= {};
  const numbers = new Intl.NumberFormat('ru-RU');
  const plurals = new Intl.PluralRules('ru-RU');
  const paths = {
    download: 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
    sliders: 'M1 4h7m5 0h10M1 12h13m5 0h4M1 20h6m5 0h11 M13 4a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0 M19 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0 M12 20a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
    settings: 'M9.8 2h4.4l.6 2.6 2.3 1.3 2.6-.7 2.1 3.6-1.9 1.9v2.6l1.9 1.9-2.1 3.6-2.6-.7-2.3 1.3-.6 2.6H9.8l-.6-2.6-2.3-1.3-2.6.7-2.1-3.6 1.9-1.9v-2.6L2.2 8.8l2.1-3.6 2.6.7 2.3-1.3Z M15.7 12a3.7 3.7 0 1 1-7.4 0 3.7 3.7 0 1 1 7.4 0',
    next: 'm9 5 7 7-7 7',
    back: 'm15 5-7 7 7 7',
    close: 'M5 5l14 14M19 5 5 19',
    eyeOff: 'M3 3l18 18M10 5.3A12 12 0 0 1 12 5c6.5 0 10 7 10 7a19 19 0 0 1-3.1 4M6.2 6.7A19 19 0 0 0 2 12s3.5 7 10 7c1.9 0 3.6-.6 5-1.4M9.8 9.8A3.1 3.1 0 0 0 14.2 14.2',
    eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
    ads: 'M3 9h5l11-5v16L8 15H3V9Zm5 0v6m-3 0 1.5 6H10l-1.5-5.7M22 10v4',
    ai: 'M10 3c.9 6.4 2.6 8.1 9 9-6.4.9-8.1 2.6-9 9-.9-6.4-2.6-8.1-9-9 6.4-.9 8.1-2.6 9-9ZM19 2v5m-2.5-2.5h5M19 17v4m-2-2h4',
    robot: 'M5 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Zm7 0V3H9m-1 9v3m8-3v3M1 12v3m22-3v3',
    company: 'M3 21V4a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v17m0-12h6a1 1 0 0 1 1 1v11M2 21h20M7 7h3m-3 4h3m-3 4h3m7-2h1m-1 4h1',
    down: 'm2 6 7 7 4-4 9 9m-7 0h7v-7',
    search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5',
    templates: 'M4 5h16M4 10h10M4 15h6m-6 5h6m4-2 5-5 2 2-5 5-3 1Z',
    filters: 'M3 4h18v2l-7 8v5l-4 2v-7L3 6Z',
    ratings: 'M4 20v-6m8 6V4m8 16V9',
    tag: 'M9 3 5 21M19 3l-4 18M3 9h19M2 15h19',
    userOff: 'M14 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM2 21v-2a5 5 0 0 1 5-5h5m4 1 6 6m-6 0 6-6',
    userOk: 'M14 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM2 21v-2a5 5 0 0 1 5-5h5m2 3 3 3 5-6',
    users: 'M12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM1 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2m1-18a4 4 0 0 1 0 8m2 3a5 5 0 0 1 4 5v2',
    check: 'm4 12 5 5L20 6',
    clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
    reset: 'M3 5v6h6m-6 0a9 9 0 1 1 2 7',
  };

  const css = `
    .panel {
      all: initial; display:block; container-type:inline-size;
      direction:ltr; color-scheme:dark; pointer-events:auto; user-select:text;
      --surface:#191d21; --raised:#242a30; --input:#121619;
      --text:#f2f5f6; --subtle:#abb6c1; --dim:#99a5b1;
      --border:#343b42; --line:#30373d; --edge:#414a53;
      --accent:#a1e77c; --tint:#263629; --on:#96df71; --off:#505962;
      --focus:#b3f993; --error:#ffaaa3;
      --ease:cubic-bezier(.2,.72,.24,1);
    }
    *, *::before, *::after { box-sizing:border-box }
    [hidden] { display:none !important }
    h2, h3, p, ul { margin:0; padding:0 }
    .surface {
      --inset:clamp(16px,5.25cqi,24px);
      max-height:calc(100dvh - 100px);
      overflow:auto; overscroll-behavior:contain;
      scrollbar-width:thin; scrollbar-color:var(--edge) transparent;
      scroll-padding-block:82px 16px;
      background:var(--surface); color:var(--text); border:1px solid var(--border);
      border-radius:18px; box-shadow:0 6px 20px #00000014;
      font:400 clamp(14px,3.8cqi,17px)/1.38 "Segoe UI",sans-serif;
      text-align:left; overflow-wrap:anywhere; -webkit-font-smoothing:antialiased;
    }
    :host([data-pc-floating]) .surface { max-height:calc(100dvh - 44px) }
    /* A shorter result list must not move the search field under the pointer. */
    :host([data-pc-floating]) .panel:not([data-view="home"]) .surface { height:620px }
    button, input, select {
      appearance:none; background:none; border:0; border-radius:9px;
      padding:0; min-width:0; color:inherit; font:inherit; text-align:inherit;
    }
    button, summary, select { cursor:pointer; user-select:none }
    button, .row, summary { display:flex; align-items:center; gap:12px }
    button, summary { min-height:32px }
    button:disabled { color:var(--dim); cursor:default }
    :focus-visible { outline:2px solid var(--focus); outline-offset:2px }
    svg { display:block; width:1.22em; height:1.22em; flex:none }
    .icon-button { min-width:32px; justify-content:center; color:var(--subtle) }
    .icon-button:hover { background:var(--raised); color:var(--text) }
    .top {
      position:sticky; top:0; z-index:2; background:var(--surface);
      padding:clamp(16px,4.8cqi,22px) var(--inset) 17px; gap:13px;
    }
    .top h2 { flex:1; font-size:clamp(19px,5.2cqi,24px); letter-spacing:-.035em; line-height:1.25; font-weight:700 }
    .sliders {
      width:clamp(32px,9cqi,40px); height:clamp(32px,9cqi,40px); padding:8px;
      color:#162010; background:var(--accent); border-radius:12px;
    }
    [data-paused] .sliders { background:var(--edge); color:var(--subtle) }
    [data-paused] .quick, [data-paused] .ranges { color:var(--subtle) }
    .panel:not([data-view="home"]) .top { gap:8px; padding-block:16px; border-bottom:1px solid var(--line) }
    .panel:not([data-view="home"]) .sliders { display:none }
    .panel:not([data-view="home"]) h2 { font-size:1.25em; letter-spacing:-.02em }
    .top .icon-button:first-child { margin-left:-6px }
    .view { padding:0 var(--inset) 18px }
    .summary, .all-settings {
      width:100%; min-height:46px; gap:10px; padding:9px 14px;
      border-radius:11px; font-weight:500; font-size:.94em;
    }
    .summary { color:#e0eddc; background:#243127; font-variant-numeric:tabular-nums }
    .summary .eyeOff, .summary .link, .summary .next { color:var(--accent) }
    .summary .link { margin-left:auto; font-size:.94em }
    .summary .next { margin-left:-5px; width:17px }
    .summary:hover:enabled { background:#2c3d2e }
    .summary:disabled { background:var(--raised) }
    .summary:disabled :is(.next,.link,.eyeOff) { display:none }
    .link { color:var(--accent); font-weight:600; font-size:.91em }
    button.link:hover:not(:disabled) { color:var(--focus); text-decoration:underline; text-underline-offset:.2em }
    .home .pc-go {margin-block:0 10px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px}
    .home .pc-go .finder {margin:0;gap:9px;min-height:39px;border-radius:10px;padding:7px 10px;color:var(--dim)}
    .pc-go .finder input{font-size:.92em;min-width:0}
    .pc-go .open-center {padding:6px 12px;color:#c5f6ad;background:#243829;border-radius:10px;font-size:.88em;font-weight:600;gap:7px}
    .pc-go .open-center:hover{background:#304c37}
    .pc-shortcuts {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;margin:10px 0}
    .pc-shortcuts button,.pc-matches button{font-size:.88em;line-height:1.28;background:#232a30;color:#d9e2e7;padding:9px 10px;gap:7px;min-width:0}
    .pc-shortcuts button svg,.pc-matches button svg{color:#9baeb9}
    .pc-shortcuts button:is(:hover,:focus-visible),.pc-matches button:is(:hover,:focus-visible){background:#303c40;color:var(--accent)}
    .pc-matches button{width:100%;margin-bottom:5px}
    .pc-pin {font-size:.81em;line-height:1.35;color:#a8b7c4;padding:3px 9px;background:#253039;width:max-content;max-width:100%;margin-bottom:10px}
    .pc-pin[aria-pressed=true]{color:var(--accent);background:#263629}
    .home .quick {padding-block:3px 10px}
    .pc-matches:not([hidden]) ~ :is(.quick,.pc-shortcuts,.ranges,.summary){display:none}
    @container(max-width:335px){.pc-go .open-center svg,.pc-shortcuts button svg{display:none}.home .pc-go .open-center{padding:5px 9px}}
    .quick { padding-block:13px; border-bottom:1px solid var(--line) }
    .switch:not(.solo), summary {
      margin-inline:-9px; padding:7px 9px;
      width:calc(100% + 18px); min-height:clamp(39px,10.2cqi,46px);
      border-radius:10px;
    }
    .switch:not(.solo) { color:#e4e9ec; font-weight:450 }
    .switch:not(.solo):hover, summary:hover { background:#ffffff0b; color:#fff }
    .switch svg, summary svg { color:var(--subtle) }
    .switch:hover svg, summary:hover svg, details[open] summary svg:not(.next) { color:var(--accent) }
    .switch .track, .next { margin-left:auto }
    .switch.solo { flex:none; min-width:38px; min-height:32px }
    .track {
      --size:clamp(20px,5.2cqi,23px); flex:none;
      width:calc(2 * var(--size) - 4px); height:var(--size);
      border-radius:var(--size); background:var(--off); padding:3px;
    }
    .top .track { --size:clamp(22px,6cqi,26px) }
    .track::after {
      content:""; display:block; height:100%; aspect-ratio:1;
      border-radius:50%; background:#edf2f6; box-shadow:0 1px 3px #0003;
    }
    [aria-checked="true"] .track { background:var(--on) }
    [aria-checked="true"] .track::after { transform:translateX(calc(var(--size) - 4px)); background:#172312 }
    [aria-checked="mixed"] .track { background:#557848 }
    [aria-checked="mixed"] .track::after {
      transform:translateX(calc(var(--size) * .5 - 2px));
      background:linear-gradient(#1b2b15,#1b2b15) center / 56% 2px no-repeat var(--accent);
    }
    .switch:hover .track { filter:brightness(1.09) }
    .ranges { display:grid; gap:12px; padding-block:13px 20px }
    .range-title { gap:8px; min-height:30px; margin-bottom:5px }
    .range-title h3 { margin-right:auto; font-size:.91em; color:#e2e7ec }
    .range-title .reset-button { margin-right:-5px; color:var(--dim); min-height:28px; min-width:28px }
    .reset-button svg { width:17px; height:17px }
    .range-title .reset-button:hover { color:var(--accent) }
    h3 { font-weight:600; font-size:1em }
    .bounds { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px }
    .bound, .entry, .finder, select {
      min-height:clamp(36px,9.3cqi,42px); border:1px solid var(--edge);
      background:var(--input); border-radius:10px; padding:6px 12px;
    }
    .bound { gap:10px; cursor:text; white-space:nowrap; color:var(--subtle); font-variant-numeric:tabular-nums }
    .bound input, .finder input { flex:1; width:100%; outline:0; color:var(--text); font-weight:500 }
    .bound input::placeholder { color:var(--dim); opacity:1; font-size:1.12em }
    .bound:has(input:not(:placeholder-shown)) { border-color:#62795b }
    .bound:focus-within, .finder:focus-within, .entry:focus, select:focus-visible {
      outline:none; border-color:var(--accent); box-shadow:0 0 0 3px #a1e77c1c;
    }
    .bound:has([aria-invalid="true"]), .entry[aria-invalid="true"] { border-color:var(--error); box-shadow:none }
    .range.paused .bound:not(:focus-within) input { color:var(--dim) }
    .all-settings { color:#e4eaee; background:var(--raised); min-height:48px }
    .all-settings svg { color:var(--subtle) }
    .all-settings:hover { background:#2d343b }
    .all-settings:hover svg { color:var(--accent) }
    .all-settings .next, summary .next { width:18px }
    .subview { padding-top:14px; padding-bottom:12px }
    .theme { margin-bottom:14px; justify-content:space-between; color:var(--subtle) }
    select { appearance:auto; max-width:67%; color:var(--text); font-size:.94em }
    details { border-top:1px solid var(--line); padding-block:4px }
    summary { list-style:none; font-weight:550; min-height:clamp(44px,11cqi,50px) }
    summary::-webkit-details-marker { display:none }
    summary .total {
      font-size:.84em; font-weight:500; color:var(--subtle); background:var(--raised);
      border-radius:6px; min-width:1.75em; padding:2px 6px; text-align:center;
    }
    details[open] > summary .next { transform:rotate(90deg) }
    .body { padding-bottom:14px; font-size:max(14px,.94em) }
    .body .ranges { padding-block:0 10px }
    .body .switch:not(.solo) { min-height:40px }
    .hint, .error, .status { font-size:max(13px,.9em); line-height:1.42; color:var(--subtle); margin-block:3px 8px }
    .status { background:var(--raised); border-radius:10px; padding:10px 12px }
    .error { color:var(--error) }
    .pc-media-title {margin:16px 0 8px;font-size:1em}
    .pc-destination {display:block;color:var(--accent);font-weight:600;overflow-wrap:anywhere}
    .pc-destination ~ .composer {display:flex;flex-wrap:wrap;gap:8px 12px;margin:12px 0}
    .pc-destination ~ .composer .row {flex:1 1 100%;max-width:480px}
    .pc-destination ~ .composer label {width:100%;margin:0}
    .composer label { display:block; margin-block:14px 8px; font-weight:600 }
    .entry { flex:1; width:100% }
    .composer .row { gap:8px; margin-bottom:5px }
    .composer .link, .story .link {
      background:var(--tint); padding:6px 11px; justify-content:center;
      min-height:36px; border-radius:9px; font-weight:500;
    }
    .composer .link:disabled, .story[data-shown] .link { background:var(--raised); color:var(--subtle) }
    .composer .link:hover:not(:disabled), .story .link:hover { background:#344935; text-decoration:none }
    ul { list-style:none }
    .item { justify-content:space-between; padding-block:2px; color:#d5dde3 }
    .item span, .story h3 { unicode-bidi:plaintext }
    .item .icon-button { margin-left:auto; flex:none; color:var(--dim) }
    .item .icon-button:hover { color:var(--error) }
    .item .icon-button svg { width:16px }
    .finder { gap:9px; min-height:42px; padding-block:4px; cursor:text; color:var(--subtle) }
    .finder input { font:inherit; font-size:max(14px,.91em) }
    .finder input::placeholder { color:var(--dim) }
    .finder input::-webkit-search-cancel-button { display:none }
    .finder button { margin-right:-7px; min-height:30px }
    .finder button svg { width:16px }
    .hidden-actions { justify-content:space-between; min-height:48px; font-size:.94em; color:var(--subtle) }
    .hidden-actions .link { flex:none; max-width:66% }
    .story { padding-block:15px; border-top:1px solid var(--line); display:grid; grid-template-columns:minmax(0,1fr) auto; align-items:center; gap:4px 12px }
    .story h3 { font-weight:600; font-size:.97em }
    .story .hint { margin:0 }
    .story .link { grid-column:2; grid-row:1 / 3; min-width:84px; font-size:max(13px,.84em) }
    .more { margin-inline:auto }
    @container (max-width: 340px) {
      .surface { --inset:14px }
      .top, .bounds, .switch, summary { gap:8px }
      .bound { padding-inline:8px; gap:6px }
      .summary, .all-settings { padding-inline:10px; gap:7px }
      .story { grid-template-columns:minmax(0,1fr); gap:5px; padding-block:12px }
      .story .link { grid-area:auto; justify-self:start }
      .finder { gap:6px; padding-inline:9px }
    }
    @media (max-height: 800px) {
      :host([data-pc-floating]) .panel:not([data-view="home"]) .surface { height:558px }
      .top { padding-block:15px }
      .quick { padding-block:8px }
      .quick .switch { min-height:40px }
      .ranges { padding-block:9px 14px; gap:6px }
      .range-title { margin-bottom:3px }
      .bound { min-height:35px; padding-block:4px }
      .home { padding-bottom:14px }
    }
    @media (max-height: 380px) { .top { position:static } }
    @media (prefers-reduced-motion: no-preference) {
      button, summary, svg, .track, .bound, .entry, .finder, select {
        transition:background-color .16s, color .16s, border-color .16s, box-shadow .16s, transform .18s var(--ease);
      }
      .track::after { transition:transform .19s var(--ease), background-color .15s }
      .switch:active .track, .icon-button:active { transform:scale(.94) }
      .summary:hover .next, .all-settings:hover .next { transform:translateX(2px) }
      .view, details[open] > .body { animation:pc-enter .18s var(--ease) }
      @keyframes pc-enter { from { opacity:.15; transform:translateY(4px) } }
    }
    @media (forced-colors: active) {
      .track { forced-color-adjust:none; background:ButtonText !important }
      .track::after { background:ButtonFace !important; box-shadow:none !important }
      .bound:focus-within, .finder:focus-within, .entry:focus, select:focus-visible { outline:2px solid Highlight }
    }
  `;

  function node(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function icon(name) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', name);
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', name === 'sliders' ? '2' : '1.75');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', paths[name]);
    svg.append(path);
    return svg;
  }
  PC.uiIcon = icon;

  function button(className, text, click) {
    const element = node('button', className, text);
    element.type = 'button';
    element.addEventListener('click', click);
    return element;
  }

  function iconButton(name, label, click) {
    const element = button('icon-button', '', click);
    element.setAttribute('aria-label', label);
    element.title = label;
    element.append(icon(name));
    return element;
  }

  function input(name, label, error) {
    const field = node('input');
    field.name = name;
    field.id = name;
    field.type = 'text';
    field.spellcheck = false;
    field.autocomplete = 'off';
    field.setAttribute('aria-label', label);
    field.setAttribute('aria-describedby', error.id);
    return field;
  }

  function warning(id) {
    const error = node('p', 'error');
    error.id = id + '-error';
    error.setAttribute('role', 'alert');
    error.hidden = true;
    return error;
  }

  function setText(element, text) {
    if (element.textContent !== text) element.textContent = text;
  }

  function countText(n) {
    const plural = plurals.select(n);
    const number = numbers.format(n);
    if (plural === 'one') return 'Скрыт ' + number + ' пост';
    return 'Скрыто ' + number + (plural === 'few' ? ' поста' : ' постов');
  }

  PC.createPanel = function createPanel(shadow, { change, reveal, close, ...extra }) {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    shadow.adoptedStyleSheets = [...shadow.adoptedStyleSheets, sheet];

    const panel = node('aside', 'panel');
    panel.lang = 'ru';
    panel.setAttribute('aria-label', 'PikaClean');
    const surface = node('div', 'surface');
    const top = node('header', 'top row');
    const views = {
      home: node('div', 'view home'),
      settings: node('div', 'view subview'),
      inspect: node('div', 'view subview'),
      hidden: node('div', 'view subview'),
    };
    surface.append(top, ...Object.values(views));
    panel.append(surface);
    shadow.append(panel);
    for (const event of ['keydown', 'keypress', 'keyup']) {
      panel.addEventListener(event, e => {
        if (e.key !== 'Escape') e.stopPropagation();
      });
    }

    let settings = PC.defaults, entries = [], homeScroll = 0;
    const sync = [];

    function toggle(key, label, solo = false) {
      const keys = key.split('+');
      const group = keys.length > 1;
      const control = button(solo ? 'switch solo' : 'switch', solo ? '' : label, () => {
        const value = !keys.every(k => settings[k]);
        change(Object.fromEntries(keys.map(k => [k, value])));
      });
      control.dataset.key = key;
      control.setAttribute('role', group ? 'checkbox' : 'switch');
      if (solo) control.setAttribute('aria-label', label);
      control.append(node('span', 'track'));
      sync.push(() => {
        const mixed = group && keys.some(k => settings[k]) && !keys.every(k => settings[k]);
        control.setAttribute('aria-checked', mixed ? 'mixed' : String(!!settings[keys[0]]));
        if (mixed) control.title = 'Включена часть фильтров. Нажмите, чтобы включить все.';
        else control.removeAttribute('title');
      });
      return control;
    }

    const back = iconButton('back', 'Назад', () => show('home', true));
    const logo = icon('sliders');
    const heading = node('h2');
    const master = toggle('enabled', 'Включить PikaClean', true);
    const dismiss = iconButton('close', 'Закрыть панель', close);
    dismiss.hidden = true;
    top.append(back, logo, heading, master, dismiss);

    const count = node('span');
    count.setAttribute('role', 'status');
    const showHidden = button('summary', '', () => show('hidden', true));
    showHidden.setAttribute('aria-label', 'Показать список скрытых постов');
    showHidden.append(icon('eyeOff'), count, node('span', 'link', 'Показать'), icon('next'));
    const quick = node('div', 'quick');
    for (const [key, title, symbol] of [
      ['ads+partners', 'Реклама и партнёры', 'ads'],
      ['ai+assist+illustrations', 'Контент ИИ', 'ai'],
      ['neuro', 'Продвижение «Нейро»', 'robot'],
      ['blogs', 'Блоги компаний', 'company'],
      ['hideLowRating', 'Плашка «Низкий рейтинг»', 'down'],
    ]) {
      const control = toggle(key, title);
      control.prepend(icon(symbol));
      quick.append(control);
    }
    const ranges = node('div', 'ranges');
    const allSettings = button('all-settings', 'Все настройки', () => show('settings', true));
    allSettings.prepend(icon('settings'));
    allSettings.append(icon('next'));
    views.home.append(showHidden, quick, ranges, allSettings);

    // Both views share the same fields, including any unfinished or invalid input.
    function range(key, label) {
      const enabled = key + 'Range';
      const group = node('section', 'range');
      const title = node('div', 'range-title row');
      const switcher = toggle(enabled, label, true);
      const resume = button('link', 'Включить', () => {
        change({ [enabled]: true });
        fields[0].focus();
      });
      resume.setAttribute('aria-label', 'Включить фильтр «' + label + '»');
      const reset = iconButton('reset', 'Очистить границы «' + label + '»', () => {
        dirty = false;
        fields.forEach(f => { f.value = ''; });
        validate(false);
        change({ [key + 'Min']: null, [key + 'Max']: null, [enabled]: false });
        fields[0].focus({ preventScroll: true });
      });
      reset.classList.add('reset-button');
      reset.addEventListener('mousedown', e => e.preventDefault());
      title.append(node('h3', '', label), reset, switcher, resume);
      const bounds = node('div', 'bounds');
      const error = warning(key);
      group.append(title, bounds, error);
      let dirty = false;
      const fields = ['от', 'до'].map((prefix, index) => {
        const wrap = node('label', 'bound row', prefix);
        const field = input(key + (index ? 'Max' : 'Min'), label + ' ' + prefix, error);
        field.inputMode = 'numeric';
        field.placeholder = index ? '∞' : '−∞';
        field.addEventListener('focus', () => {
          if (!dirty && settings[field.name] != null) field.value = String(settings[field.name]);
        });
        field.addEventListener('input', () => {
          dirty = true;
          reset.hidden = false;
          validate(false);
        });
        field.addEventListener('blur', save);
        field.addEventListener('keydown', e => {
          if (e.key === 'Enter' && !e.isComposing) {
            e.preventDefault();
            save();
          }
        });
        wrap.append(field);
        bounds.append(wrap);
        return field;
      });

      function validate(final) {
        const raw = fields.map(f => PC.clean(f.value).replace(/^−/, '-'));
        const values = raw.map(PC.num);
        const invalid = raw.map((v, i) => v !== '' && values[i] === null);
        const reversed = !invalid.some(Boolean) && values.every(v => v !== null) && values[0] > values[1];
        const bad = invalid.some((flag, i) => flag && (final || !/^[+-]$/.test(raw[i])));
        const message = bad ? 'Введите целое число или оставьте поле пустым.'
          : reversed ? 'Значение «от» не должно превышать «до».' : '';
        error.hidden = !message;
        setText(error, message);
        fields.forEach((f, i) => f.setAttribute('aria-invalid', String(reversed || (bad && invalid[i]))));
        return message ? null : values;
      }

      function save() {
        if (dirty) {
          const values = validate(true);
          if (!values) return;
          dirty = false;
          change({ [key + 'Min']: values[0], [key + 'Max']: values[1], [enabled]: values.some(v => v !== null) });
        }
        refresh();
      }

      function refresh() {
        const paused = !settings[enabled] && fields.some(f => settings[f.name] != null);
        group.classList.toggle('paused', paused);
        reset.hidden = !dirty && fields.every(f => settings[f.name] == null);
        switcher.hidden = panel.dataset.view !== 'settings';
        resume.hidden = !paused || !switcher.hidden;
        if (!dirty) {
          for (const f of fields) {
            if (shadow.activeElement !== f) f.value = settings[f.name] == null ? '' : numbers.format(settings[f.name]);
          }
        }
      }
      sync.push(refresh);
      return group;
    }
    ranges.append(range('author', 'Рейтинг автора'), range('post', 'Рейтинг поста'));

    function section(label, symbol) {
      const details = node('details');
      const header = node('summary');
      const name = node('span', '', label);
      const total = node('span', 'total');
      total.hidden = true;
      header.append(icon(symbol), name, total, icon('next'));
      const body = node('div', 'body');
      details.append(header, body);
      views.settings.append(details);
      return { details, header, total, body };
    }

    // Render large lists only while their section is open. An unrelated update
    // must not replace a focused removal button or clear an unsent phrase.
    function list(section, key, label, editable, hint) {
      const { details, header, body, total } = section;
      const rows = node('ul');
      rows.setAttribute('aria-label', label);
      let field, previous;
      const empty = node('p', 'hint', hint);
      if (editable) {
        const form = node('form', 'composer');
        const caption = node('label', '', label);
        caption.htmlFor = key;
        const error = warning(key);
        field = input(key, label, error);
        field.className = 'entry';
        const add = node('button', 'link', 'Добавить');
        add.type = 'submit';
        add.disabled = true;
        const row = node('div', 'row');
        row.append(field, add);
        form.append(caption, row, error);
        const editor=PC.phraseEditor({node,key,form,field,getSettings:()=>settings,preview:extra.preview});
        body.append(form);
        field.addEventListener('input', () => {
          error.hidden = true;
          field.removeAttribute('aria-invalid');
          add.disabled = !field.value.trim();
        });
        form.addEventListener('submit', event => {
          event.preventDefault();
          const value = PC.clean(field.value);
          const items = settings[key];
          const message = value.length > 140 ? 'Не больше 140 символов.'
            : items.length >= 100 ? 'В списке уже 100 записей. Удалите одну, чтобы добавить новую.'
            : items.some(s => PC.fold(s) === PC.fold(value)) ? 'Такая запись уже есть.' : '';
          if (message) {
            setText(error, message);
            error.hidden = false;
            field.setAttribute('aria-invalid', 'true');
          } else if (value) {
            change(editor.patch(value));
            field.value = '';
            editor.refresh();
            add.disabled = true;
          }
          field.focus();
        });
      } else {
        body.append(empty);
      }
      body.append(rows);

      let renderedOptions;
      function render() {
        const items = settings[key];
        if (!editable || key === 'blockedTags') {
          total.hidden = !items.length;
          setText(total, numbers.format(items.length));
        }
        if (!details.open || panel.dataset.view !== 'settings') return;
        if (renderedOptions===settings.phraseOptions&&(previous === items || (previous?.length === items.length && previous.every((v, i) =>
          editable ? v === items[i] : v.id === items[i].id && v.name === items[i].name)))) return;
        renderedOptions=settings.phraseOptions;
        previous = items;
        empty.hidden = items.length > 0;
        const active = shadow.activeElement;
        const index = active && rows.contains(active) ? [...rows.children].indexOf(active.parentElement) : -1;
        rows.replaceChildren(...items.map(item => {
          const text = editable ? item : item.name || item.id;
          const row = node('li', 'row item');
          const remove = iconButton('close', 'Удалить «' + text + '»', () => {
            const patch={ [key]: settings[key].filter(v => editable ? v !== item : v.id !== item.id) };
            if(editable) {
              const id=key+':'+PC.fold(text);
              patch.phraseOptions={...settings.phraseOptions};delete patch.phraseOptions[id];
              patch.ruleActions={...settings.ruleActions};delete patch.ruleActions[id];
            }
            change(patch);
          });
          const option=settings.phraseOptions[key+':'+PC.fold(text)];
          const suffix=option?.loose?' · гибко':option?[option.whole?' · слово':'',option.scope==='body'?' · текст':option.scope==='title'?' · заголовок':''].join(''):'';
          row.append(node('span', '', text+suffix), remove);
          return row;
        }));
        if (index >= 0) (rows.children[Math.min(index, items.length - 1)]?.lastChild || field || header).focus();
      }
      details.addEventListener('toggle', render);
      sync.push(render);
    }

    const themeRow = node('label', 'row theme', 'Тема ленты');
    const theme = node('select');
    theme.name = 'theme';
    for (const [value, name] of [['clean', 'PikaClean'], ['original', 'Как на Пикабу'], ['minimal', 'Минимализм']]) {
      const option = node('option', '', name);
      option.value = value;
      theme.append(option);
    }
    theme.addEventListener('change', () => change({ theme: theme.value }));
    sync.push(() => { theme.value = settings.theme; });
    themeRow.append(theme);
    views.settings.append(themeRow);

    const templates = section('Шаблоны постов', 'templates');
    templates.body.append(
      toggle('doubleQuestions', 'Два вопроса в конце'),
      node('p', 'hint', 'Два вопроса подряд или «??» в конце поста.'),
    );
    list(templates, 'endings', 'Фраза в конце поста', true);
    list(templates, 'fragments', 'Фраза в заголовке или тексте', true);
    templates.body.append(node('p', 'hint', 'Регистр не важен. Предпросмотр учитывает уже загруженные посты.'));

    const filters = section('Что скрывать', 'filters');
    for (const [key, title] of [
      ['ads', 'Реклама, скидки и промокоды'], ['partners', 'Партнёрские посты'],
      ['donations', 'Донаты в постах'],
      ['ai', 'Тег «Контент нейросетей»'], ['assist', 'Тег «При участии ИИ»'], ['illustrations', 'Указано использование ИИ'],
      ['neuro', 'Продвижение «Нейро»'], ['plus', 'Авторы с Пикабу+'],
      ['blogs', 'Блоги компаний'],
      ['sidebarGames', 'Пикабу Игры в боковой панели'], ['games', 'Карусель игр в ленте'],
      ['oneTap', 'Всплывающий вход Яндекса'], ['festive', 'Праздничное оформление'],
    ]) filters.body.append(toggle(key, title));

    const ratings = section('Рейтинги', 'ratings');
    const hoverStatus = node('p', 'status');
    ratings.body.append(
      toggle('hideLowRating', 'Скрывать посты с низким рейтингом'),
      node('p', 'hint', 'По плашке «Низкий рейтинг» на Пикабу. Числовые границы задаются отдельно.'),
      toggle('hideNoAuthor', 'Авторы с прочерком вместо рейтинга'),
      toggle('autoHover', 'Загружать рейтинги автоматически'),
      node('p', 'hint', 'Рейтинг появится рядом с ником даже без фильтра. PikaClean запрашивает открытые профили Пикабу по одному, без cookies.'),
      hoverStatus,
    );
    list(section('Теги', 'tag'), 'blockedTags', 'Скрывать посты с тегом', true);
    for (const [key, label, symbol] of [
      ['blockedAuthors', 'Скрытые авторы', 'userOff'],
      ['allowedAuthors', 'Разрешённые авторы', 'userOk'],
      ['blockedCommunities', 'Скрытые сообщества', 'users'],
    ]) list(section(label, symbol), key, label, false, 'Список пуст. Добавляйте через меню поста.');

    const options = {section,button,node,sync,change,getSettings:()=>settings,toggle,...extra};
    PC.mountTools({...options,pick:()=>{close();extra.pick()}});
    PC.mountAdvanced(options);
    const criteria=PC.mountCriteria({...options,show});
    PC.mountSmart?.(options);
    PC.mountDesign?.(options);
    PC.mountMedia?.(options);
    PC.mountLibrary(options);
    PC.mountReader(options);
    PC.mountBackup(options);
    const features=PC.mountFeatures({...options,views,shadow,show});
    const insights=PC.mountInsights({...options,views,shadow});
    const areas=Array.from(views.settings.querySelectorAll(':scope > details')).map(details=>{
      const title=details.querySelector('summary span').textContent;
      const symbol=details.querySelector('summary svg')?.classList[0]||'settings';
      return {title,details,symbol};
    });
    const aliases={'Скорость и диагностика':'Скорость','Реакции на пост':'Реакции','Текст и обсуждения':'Текст',
      'Читать позже и заметки':'Закладки','Читалка и управление':'Читалка','Суммы и проценты':'Группы реакций',
      'Личная оценка авторов':'Мои оценки','Статистика за сегодня':'Статистика'};
    const shortcuts=node('div','pc-shortcuts'),bar=node('div','pc-go');
    const matches=node('div','pc-matches'),command=node('input'),label=node('label','row finder');
    matches.hidden=true;command.autocomplete='off';command.placeholder='Найти настройку';
    command.setAttribute('aria-label','Быстрый поиск настроек');label.append(icon('search'),command);
    const center=button('open-center','Центр',async()=>{
      if(!chrome.runtime.sendMessage){show('settings',true);return}
      const ok=await chrome.runtime.sendMessage({type:'pc-center'}).catch(()=>false);
      if(!ok)extra.notify('Откройте настройки расширения в Chrome.');
    });
    center.title='Центр управления в отдельной вкладке';center.prepend(icon('settings'));
    bar.append(label,center);views.home.prepend(bar,matches);
    if(!chrome.runtime.sendMessage)center.hidden=true;
    showHidden.after(shortcuts);
    function jump(area,target){
      command.value='';matches.hidden=true;
      insights.clearFilter();show('settings',false);
      for(const row of areas)row.details.open=row===area;
      const item=target||area.details.querySelector('summary');
      requestAnimationFrame(()=>{
        const top=surface.getBoundingClientRect().top;
        surface.scrollTop+=item.getBoundingClientRect().top-top-88;
        item.focus({preventScroll:true});
      });
    }
    const pins=new Map();
    for(const area of areas){
      const pin=button('pc-pin','',()=>{
        const a=settings.quickSections;
        if(!a.includes(area.title)&&a.length>=6){extra.notify('Уже закреплено 6 разделов. Сначала открепите один.');return}
        change({quickSections:a.includes(area.title)?a.filter(t=>t!==area.title):[...a,area.title]});
      });
      area.details.querySelector('.body').prepend(pin);
      pins.set(area,pin);
    }
    let previousPins;
    sync.push(()=>{
      const keys=settings.quickSections,signature=JSON.stringify(keys);
      if(signature===previousPins)return;
      previousPins=signature;shortcuts.replaceChildren();
      for(const [area,pin] of pins){
        const enabled=keys.includes(area.title);
        pin.setAttribute('aria-pressed',String(enabled));
        pin.textContent=enabled?'✓ Закреплено · Открепить':'+ Закрепить в панели';
      }
      for(const name of keys){
        const area=areas.find(x=>x.title===name);
        if(!area)continue;
        const b=button('',aliases[name]||name,()=>jump(area));
        b.prepend(icon(area.symbol));b.title=name;
        shortcuts.append(b);
      }
      shortcuts.hidden=!shortcuts.childElementCount;
    });
    command.oninput=()=>{
      const q=PC.fold(command.value);
      matches.hidden=!q;matches.replaceChildren();if(!q)return;
      for(const area of areas){
        const candidates=Array.from(area.details.querySelectorAll('.switch,label,h3'));
        const hit=candidates.find(n=>PC.fold(n.textContent||n.getAttribute('aria-label')).includes(q));
        const byName=PC.fold(area.title+' '+(aliases[area.title]||'')).includes(q)||
          !hit&&PC.fold(PC.searchTerms[area.title]).includes(q);
        if(!byName&&!hit)continue;
        const title=byName?area.title:hit.textContent.trim().slice(0,70)||area.title;
        const b=button('',title,()=>jump(area,byName?null:hit.matches('button')?hit:hit.querySelector('input,select')));
        b.title=area.title;b.prepend(icon(area.symbol));matches.append(b);
        if(matches.childElementCount===8)break;
      }
      if(!matches.childElementCount)matches.append(node('p','hint','Совпадений нет. Попробуйте другое слово.'));
    };
    command.onkeydown=e=>{
      if(e.key==='Enter'||e.key==='ArrowDown'){e.preventDefault();const first=matches.querySelector('button');if(e.key==='Enter')first?.click();else first?.focus()}
    };
    const finder = node('div', 'row finder');
    const search = node('input');
    search.type = 'search';
    search.autocomplete = 'off';
    search.placeholder = 'Заголовок или причина';
    search.setAttribute('aria-label', 'Поиск по скрытым постам');
    const clearSearch = iconButton('close', 'Очистить поиск', () => {
      search.value = '';
      runSearch();
      search.focus();
    });
    finder.append(icon('search'), search, clearSearch);
    finder.addEventListener('click', e => {
      if (!e.target.closest('button')) search.focus();
    });
    const actions = node('div', 'row hidden-actions');
    const hiddenCount = node('span');
    hiddenCount.setAttribute('role', 'status');
    const pageSize = 40;
    let limit = pageSize, query = '', results = [];
    const revealAll = button('link', '', () => {
      const target = query ? new Set(results.map(e => e.key)) : '*';
      reveal(target, results.some(e => !e.revealed));
    });
    actions.append(hiddenCount, revealAll);
    const empty = node('p', 'hint');
    const stories = node('ul');
    const more = button('link more', 'Показать ещё', () => {
      const firstNew = limit;
      limit += pageSize;
      renderHidden();
      stories.children[firstNew]?.querySelector('button').focus();
    });
    views.hidden.append(finder, actions, empty, stories, more);
    function runSearch() {
      query = PC.fold(search.value);
      limit = pageSize;
      surface.scrollTop = 0;
      renderHidden();
    }
    search.addEventListener('input', runSearch);
    const cards = new Map();
    function renderHidden() {
      const n = entries.reduce((sum, item) => sum + !item.revealed, 0);
      setText(count, settings.enabled ? countText(n) : 'Фильтры выключены');
      showHidden.disabled = !settings.enabled;
      if (panel.dataset.view !== 'hidden') return;
      features.refreshStats();
      const active = shadow.activeElement;
      clearSearch.hidden = !search.value;
      results = query ? entries.filter(e => PC.fold(e.title + ' ' + e.reasons.join(' ')).includes(query)) : entries;
      const batch = results.slice(0, limit);
      finder.hidden = !entries.length && !search.value;
      actions.hidden = !results.length;
      empty.hidden = !actions.hidden;
      setText(empty, query ? 'Совпадений нет. Попробуйте другое слово.' : 'На этой странице пока нет скрытых постов.');
      setText(hiddenCount, query ? 'Найдено ' + numbers.format(results.length) : countText(n));
      setText(revealAll, query ? results.some(e => !e.revealed) ? 'Показать найденные' : 'Скрыть найденные'
        : n ? 'Показать все' : 'Скрыть все');
      more.hidden = limit >= results.length;
      const live = new Set(batch.map(e => e.key));
      for (const [key, card] of cards) {
        if (live.has(key)) continue;
        card.row.remove();
        cards.delete(key);
      }
      batch.forEach(({ key, title, reasons, revealed }, i) => {
        let card = cards.get(key);
        if (!card) {
          const row = node('li', 'story');
          const action = button('link', '', () => reveal(key, !card.revealed));
          card = { row, action, title: node('h3'), reason: node('p', 'hint') };
          row.append(card.title, card.reason, action);
          cards.set(key, card);
        }
        card.revealed = revealed;
        card.row.toggleAttribute('data-shown', revealed);
        setText(card.title, title || 'Пост без заголовка');
        setText(card.reason, reasons.join(' · '));
        setText(card.action, revealed ? 'Скрыть' : 'Показать');
        card.action.setAttribute('aria-label', card.action.textContent + ' «' + card.title.textContent + '»');
        if (stories.children[i] !== card.row) stories.insertBefore(card.row, stories.children[i] || null);
      });
      if (active && (active.closest('[hidden]') || !active.isConnected)) {
        (results.length ? revealAll : finder.hidden ? back : search).focus({preventScroll:true});
      } else if (active && active!==shadow.activeElement && stories.contains(active)) {
        active.focus({preventScroll:true});
      }
    }

    function updateStatus(status){
      hoverStatus.hidden = !status;
      setText(hoverStatus, status);
    }
    function update(next, hiddenEntries, status = '') {
      const changed = settings !== next;
      settings = next;
      entries = hiddenEntries;
      if (changed) {
        panel.toggleAttribute('data-paused', !settings.enabled);
        for (const refresh of sync) refresh();
      }
      updateStatus(status);
      renderHidden();
    }

    function show(view, focus) {
      const before = panel.dataset.view;
      if (before === 'home') homeScroll = surface.scrollTop;
      panel.dataset.view = view;
      const home = view === 'home';
      back.hidden = home;
      master.hidden = !home;
      setText(heading, home ? 'PikaClean' : view === 'settings' ? 'Все настройки' : view==='inspect'?'Почему я это вижу?':'Скрытые посты');
      if(view!=='settings')insights.clearFilter();
      if(view!=='inspect')views.inspect.replaceChildren();
      for (const [name, content] of Object.entries(views)) content.hidden = name !== view;
      if (view === 'settings') ratings.body.prepend(ranges);
      else if (ranges.parentElement !== views.home) allSettings.before(ranges);
      if (view !== 'hidden') {
        search.value = query = '';
        results = [];
        limit = pageSize;
        stories.replaceChildren();
        cards.clear();
      }
      if (settings) {
        for (const refresh of sync) refresh();
        renderHidden();
      }
      surface.scrollTop = home && focus ? homeScroll : 0;
      if (focus) (home ? before === 'hidden' ? showHidden : allSettings : back).focus({ preventScroll: true });
    }

    show('home', false);
    return {
      update, updateStatus, areas, settings(){show('settings',false)},
      setCompact(compact) {
        if (!compact && shadow.activeElement === dismiss) (master.hidden ? back : master).focus();
        dismiss.hidden = !compact;
      },
      home() { show('home', false); },
      escape() {
        if(panel.dataset.view==='home'&&command.value){command.value='';command.oninput();command.focus()}
        else if (panel.dataset.view === 'hidden' && search.value) clearSearch.click();
        else if (panel.dataset.view !== 'home') show('home', true);
        else return false;
        return true;
      },
      hiddenStories() { show('hidden', true); },
      inspect(el){extra.openPanel();show('inspect',true);insights.inspect(el)},
      except(current) {extra.openPanel();insights.clearFilter();show('settings',true);criteria.except(current)},
      snooze(current) {extra.openPanel();insights.clearFilter();show('settings',true);features.snooze(current)},
    };
  };
})();
