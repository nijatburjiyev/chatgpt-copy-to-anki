// ==UserScript==
// @name         Copy Selection for Anki - Visualizations V8
// @namespace    https://chatgpt.com/
// @version      8.1.0
// @description  Copy selected web content to Anki as clean rich HTML with recovered TeX and ChatGPT-style highlighted code cards.
// @match        https://chatgpt.com/*
// @match        https://chat.openai.com/*
// @run-at       document-idle
// @require      https://cdn.jsdelivr.net/gh/highlightjs/cdn-release@11.11.1/build/highlight.min.js
// @require      https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js
// @grant        none
// ==/UserScript==

(() => {
  'use strict';

  const VERSION = '8.1.0';

  const CONFIG = {
    // macOS: Command + Option + Shift + C
    // Windows/Linux: Ctrl + Alt + Shift + C
    hotkeyCode: 'KeyC',
    debug: false,
    showToast: true,
    overrideNormalCopy: false,
    mediaTimeoutMs: 12000,
    maxImagePixels: 16000000,

    // Auto-detection is used only when there is no explicit language label.
    // The threshold prevents diagrams such as "B → A" from being mislabeled.
    autoDetectMinRelevance: 2,
  };

  let lastSelectionRange = null;
  const captureCanvas = typeof html2canvas === 'function' ? html2canvas : window.html2canvas;
  const snapshots = new Map();
  let snapshotId = 0;
  let snapshotQueue = Promise.resolve();
  async function captureVisual(live) {
    const rect=live.getBoundingClientRect(), clone=live.cloneNode(true);
    const originals=[live,...live.querySelectorAll('*')], copies=[clone,...clone.querySelectorAll('*')];
    const properties=['display','position','top','left','right','bottom','width','height','min-width','max-width','box-sizing','grid-template-columns','grid-template-rows','grid-column','grid-row','flex','flex-direction','flex-wrap','align-items','justify-content','gap','padding','margin','background-color','color','border','border-radius','font-family','font-size','font-weight','line-height','text-align','white-space','overflow','opacity','transform','fill','stroke','stroke-width'];
    copies.forEach((copy,i)=>{const css=getComputedStyle(originals[i]);copy.removeAttribute('class');copy.removeAttribute('id');for(const attr of [...copy.attributes])if(/^on/i.test(attr.name))copy.removeAttribute(attr.name);for(const key of properties)copy.style.setProperty(key,css.getPropertyValue(key));});
    clone.querySelectorAll('script,iframe,object,embed,button,[role="button"],link,style').forEach(el=>el.remove());
    const frame=document.createElement('iframe');frame.setAttribute('aria-hidden','true');frame.style.cssText='position:fixed;left:-10000px;top:0;border:0;width:'+Math.ceil(rect.width)+'px;height:'+Math.ceil(rect.height)+'px;';
    document.body.append(frame);
    try {const doc=frame.contentDocument;doc.body.style.cssText='margin:0;background:white';doc.body.append(clone);clone.style.margin='0';clone.style.position='relative';clone.style.width=Math.ceil(rect.width)+'px';
      const canvas=await captureCanvas(clone,{backgroundColor:'#fff',scale:Math.min(2,2048/Math.max(rect.width,rect.height,1)),useCORS:true,imageTimeout:12000,logging:false});
      return canvas.toDataURL('image/png');
    } finally {frame.remove();}
  }
  function responseRoots() {
    const candidates = [...document.querySelectorAll('[data-response-body], [data-message-author-role="assistant"], [data-markdown-text-style="assistant-message"], [data-dil-response]')];
    return candidates.filter(el => (el.textContent.trim() || el.querySelector('img,canvas')) && !candidates.some(other => other !== el && other.contains(el)));
  }
  function buildPayloadFromResponse(index) {
    const roots = responseRoots();
    const source = roots[index == null ? roots.length - 1 : index];
    if (!source) throw new Error('No completed response found.');
    const range = document.createRange(); range.selectNodeContents(source);
    source.animate([{outline:'2px solid #10b981'}, {outline:'2px solid transparent'}], {duration:1200});
    return payloadFromRange(range);
  }
  function payloadFromRange(range) {
    const root = cloneSelectionFragment(range);
    const stats = createStats(); normalizeFragment(root, stats);
    for (const el of [...root.children]) {
      if (el.matches('h1,h2,h3,h4,table,pre,figure,div') || el.querySelector('img,table,pre')) {
        const gap = document.createElement('p'); gap.append(document.createElement('br')); el.after(gap);
      }
    }
    return {html:root.innerHTML.trim(), text:fragmentToPlainText(root).replace(/\u2063/g,''), stats};
  }


  const LANGUAGE_ALIASES = {
    javascript: 'javascript',
    js: 'javascript',
    jsx: 'javascript',
    typescript: 'typescript',
    ts: 'typescript',
    tsx: 'typescript',
    python: 'python',
    py: 'python',
    java: 'java',
    kotlin: 'kotlin',
    kt: 'kotlin',
    swift: 'swift',
    c: 'c',
    'c++': 'cpp',
    cpp: 'cpp',
    'c#': 'csharp',
    csharp: 'csharp',
    cs: 'csharp',
    go: 'go',
    golang: 'go',
    rust: 'rust',
    rs: 'rust',
    ruby: 'ruby',
    rb: 'ruby',
    php: 'php',
    scala: 'scala',
    bash: 'bash',
    shell: 'bash',
    sh: 'bash',
    zsh: 'bash',
    powershell: 'powershell',
    ps1: 'powershell',
    sql: 'sql',
    json: 'json',
    yaml: 'yaml',
    yml: 'yaml',
    xml: 'xml',
    html: 'xml',
    css: 'css',
    scss: 'scss',
    less: 'less',
    markdown: 'markdown',
    md: 'markdown',
    dockerfile: 'dockerfile',
    docker: 'dockerfile',
    plaintext: null,
    text: null,
    plain: null,
    pseudocode: null,
    pseudo: null,
    ascii: null,
    diagram: null,
  };

  const LANGUAGE_LABELS = {
    javascript: 'JavaScript',
    typescript: 'TypeScript',
    python: 'Python',
    java: 'Java',
    kotlin: 'Kotlin',
    swift: 'Swift',
    c: 'C',
    cpp: 'C++',
    csharp: 'C#',
    go: 'Go',
    rust: 'Rust',
    ruby: 'Ruby',
    php: 'PHP',
    scala: 'Scala',
    bash: 'Shell',
    powershell: 'PowerShell',
    sql: 'SQL',
    json: 'JSON',
    yaml: 'YAML',
    xml: 'HTML / XML',
    css: 'CSS',
    scss: 'SCSS',
    less: 'Less',
    markdown: 'Markdown',
    dockerfile: 'Dockerfile',
  };

  const HIGHLIGHT_LANGUAGES = [
    'java', 'javascript', 'typescript', 'python',
    'c', 'cpp', 'csharp', 'kotlin', 'swift',
    'go', 'rust', 'ruby', 'php', 'scala',
    'bash', 'powershell', 'sql', 'json',
    'yaml', 'xml', 'css', 'scss', 'less',
    'markdown', 'dockerfile'
  ];

  // Light syntax colors close to the reference UI.
  const HLJS_INLINE_STYLES = {
    'hljs-comment': 'color:#6e7781;font-style:italic',
    'hljs-quote': 'color:#6e7781;font-style:italic',

    'hljs-keyword': 'color:#d1242f;font-weight:600',
    'hljs-selector-tag': 'color:#d1242f;font-weight:600',
    'hljs-literal': 'color:#0550ae',
    'hljs-section': 'color:#8250df;font-weight:600',
    'hljs-link': 'color:#0969da',

    'hljs-built_in': 'color:#953800',
    'hljs-type': 'color:#953800',

    'hljs-title': 'color:#8250df',
    'hljs-function': 'color:#8250df',

    'hljs-string': 'color:#0a3069',
    'hljs-regexp': 'color:#0a3069',
    'hljs-attribute': 'color:#0a3069',

    'hljs-number': 'color:#0550ae',
    'hljs-symbol': 'color:#0550ae',
    'hljs-bullet': 'color:#0550ae',
    'hljs-template-variable': 'color:#0550ae',

    'hljs-variable': 'color:#24292f',
    'hljs-params': 'color:#24292f',

    'hljs-property': 'color:#0550ae',
    'hljs-attr': 'color:#0550ae',

    'hljs-meta': 'color:#8250df',
    'hljs-tag': 'color:#116329',
    'hljs-name': 'color:#116329',

    'hljs-selector-id': 'color:#953800',
    'hljs-selector-class': 'color:#953800',

    'hljs-addition': 'color:#116329;background:rgba(46,160,67,.10)',
    'hljs-deletion': 'color:#82071e;background:rgba(255,129,130,.16)',
    'hljs-emphasis': 'font-style:italic',
    'hljs-strong': 'font-weight:700'
  };

  const CODE_CARD_STYLE = [
    'margin:1.1em 0 1.3em',
    'background:#f5f5f5',
    'border:1px solid #e8e8e8',
    'border-radius:20px',
    'overflow:hidden'
  ].join(';');

  const CODE_HEADER_STYLE = [
    'display:flex',
    'align-items:center',
    'gap:9px',
    'padding:11px 18px 4px',
    'color:#202123',
    'font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Helvetica,Arial,sans-serif',
    'font-size:13px',
    'font-weight:600',
    'line-height:1.4'
  ].join(';');

  const CODE_ICON_STYLE = [
    'font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace',
    'font-size:12px',
    'font-weight:700',
    'color:#4b4d51'
  ].join(';');

  const CODE_PRE_STYLE = [
    'box-sizing:border-box',
    'width:100%',
    'max-width:100%',
    'margin:0',
    'padding:12px 20px 18px',
    'overflow-x:auto',
    'overflow-y:hidden',
    'background:transparent',
    'color:#1f2328',
    'border:0',
    'font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,Liberation Mono,Courier New,monospace',
    'font-size:14px',
    'line-height:1.55',
    'text-align:left',
    'white-space:pre',
    'tab-size:4'
  ].join(';');

  const CODE_INLINE_STYLE = [
    'display:block',
    'min-width:max-content',
    'margin:0',
    'padding:0',
    'background:transparent',
    'color:#1f2328',
    'border:0',
    'font:inherit',
    'white-space:pre'
  ].join(';');

  const PLAIN_PRE_STYLE = [
    'box-sizing:border-box',
    'width:100%',
    'max-width:100%',
    'margin:1.1em 0 1.3em',
    'padding:16px 20px',
    'overflow-x:auto',
    'overflow-y:hidden',
    'background:#f5f5f5',
    'color:#1f2328',
    'border:1px solid #e8e8e8',
    'border-radius:20px',
    'font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,Liberation Mono,Courier New,monospace',
    'font-size:14px',
    'line-height:1.55',
    'text-align:left',
    'white-space:pre',
    'tab-size:4'
  ].join(';');

  function asElement(node) {
    if (!node) return null;
    return node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
  }

  function getHLJS() {
    // A userscript manager can scope @require variables to its own wrapper.
    try {
      const local = typeof hljs === 'undefined' ? null : hljs;
      return [local, window.hljs, globalThis.hljs].find(lib =>
        typeof lib?.highlight === 'function' && typeof lib.getLanguage === 'function') || null;
    } catch { return null; }
  }

  // Rebuild known syntax spans using only text and our own readable colors.
  function codeFormatting(node, text, language) {
    try {
      if (node?.querySelector('span[class]')) {
        const box = document.createElement('code');
        const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
        let token, colored = false;
        while ((token = walker.nextNode())) {
          const span = token.parentElement.closest('span[class*="text-codex-syntax-"],span[class*="hljs-"]');
          const classes = span && node.contains(span) ? [...span.classList].map(c =>
            c.replace(/^text-codex-syntax-/, 'hljs-').replace(/^hljs-variable$/, 'hljs-title')) : [];
          const style = inlineStyleForHighlightClasses(classes.join(' '));
          if (!style) { box.append(token.data); continue; }
          const part = document.createElement('span');
          part.style.cssText = style;
          part.textContent = token.data;
          box.append(part);
          colored = true;
        }
        if (colored && box.textContent === text)
          return {language: language || 'Code', highlighted:true, html:box.innerHTML};
      }
      const result = highlightCode(text, language);
      if (result.highlighted) {
        const check = document.createElement('template');
        check.innerHTML = result.html;
        if (check.content.textContent === text && check.content.querySelector('span[style]')) return result;
      }
    } catch { /* Color is optional. Keep the original code below. */ }
    return {language, highlighted:false};
  }

  function normalizeLanguage(value) {
    if (!value) return null;

    let v = String(value)
      .trim()
      .toLowerCase()
      .replace(/^language-/, '')
      .replace(/^lang-/, '')
      .replace(/\s+/g, ' ');

    if (Object.prototype.hasOwnProperty.call(LANGUAGE_ALIASES, v)) {
      return LANGUAGE_ALIASES[v];
    }

    return null;
  }

  function languageLabel(language) {
    return LANGUAGE_LABELS[language] || language || '';
  }

  function rememberCurrentSelection() {
    const selection = window.getSelection();

    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
      return;
    }

    try {
      const range = selection.getRangeAt(0);
      const root = range.commonAncestorContainer.getRootNode?.();
      if (root?.host?.matches?.('[data-anki-copy-ui]')) return;
      lastSelectionRange = range.cloneRange();
    } catch (_) {}
  }

  document.addEventListener('selectionchange', rememberCurrentSelection, true);
  document.addEventListener('mouseup', () => setTimeout(rememberCurrentSelection, 0), true);
  document.addEventListener('keyup', () => setTimeout(rememberCurrentSelection, 0), true);

  const MATH_BOUNDARY_SELECTOR = [
    '[data-math-source]',
    '[role="math"]',
    '.katex-display',
    '.katex',
    'mjx-container',
    'math',
    'script[type^="math/tex"]'
  ].join(',');

  function closestMathBoundary(node) {
    const el = asElement(node);
    if (!el) return null;

    const source = el.closest('[data-math-source]');
    if (source) return source;

    return el.closest(MATH_BOUNDARY_SELECTOR);
  }

  function findCodeShellFromElement(el) {
    if (!el) return null;

    const codeLike = el.closest(
      'code, pre, #code-block-viewer, .cm-editor, [data-code-block]'
    );

    if (!codeLike) return null;

    const currentShell = el.closest('[data-markdown-copy="code-block"]');
    if (currentShell && currentShell.querySelector('pre code')) return currentShell;

    const viewer =
      el.closest('#code-block-viewer, .cm-editor') ||
      codeLike.closest?.('#code-block-viewer, .cm-editor');

    if (viewer) {
      let current = viewer;

      for (let depth = 0; current && depth < 10; depth += 1) {
        const hasCode = !!current.querySelector?.('pre code');
        const hasCopyControl = !!current.querySelector?.(
          'button[aria-label="Copy"], [role="button"][aria-label="Copy"]'
        );

        if (hasCode && hasCopyControl) {
          return current;
        }

        current = current.parentElement;
      }
    }

    return el.closest('pre') || codeLike;
  }

  function closestCodeBoundary(node) {
    return findCodeShellFromElement(asElement(node));
  }

  function getExpandedSelectionRange() {
    const selection = window.getSelection();
    let range = null;

    if (selection && selection.rangeCount > 0 && !selection.isCollapsed) {
      try {
        range = selection.getRangeAt(0).cloneRange();
        lastSelectionRange = range.cloneRange();
      } catch (_) {}
    }

    if (!range && lastSelectionRange) {
      try {
        range = lastSelectionRange.cloneRange();
      } catch (_) {
        lastSelectionRange = null;
      }
    }

    if (!range || range.collapsed || !range.startContainer.isConnected) return null;

    const startMath = closestMathBoundary(range.startContainer);
    const endMath = closestMathBoundary(range.endContainer);
    const startCode = closestCodeBoundary(range.startContainer);
    const endCode = closestCodeBoundary(range.endContainer);

    // Include the container itself: cloneContents omits the common ancestor.
    // Box-based visuals (including LCS tiles) need their entire outer card.
    const visualBoundary = (node) => {
      const element = asElement(node);
      const cards = [];
      for (let current = element; current; current = current.parentElement) {
        if (current.matches('[data-d-component="box"][data-d-has-border]')) cards.push(current);
        if (current.matches('[data-message-author-role], article')) break;
      }
      return cards.at(-1) || element?.closest('[data-d-component="grid"], [data-d-component="svg"], .recharts-wrapper, canvas');
    };
    const startVisual = visualBoundary(range.startContainer);
    const endVisual = visualBoundary(range.endContainer);
    const startBoundary = startVisual || startCode || startMath;
    const endBoundary = endVisual || endCode || endMath;

    if (startBoundary) {
      try { range.setStartBefore(startBoundary); } catch (_) {}
    }

    if (endBoundary) {
      try { range.setEndAfter(endBoundary); } catch (_) {}
    }

    return range;
  }

  function isDisplayMathElement(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return false;

    const style = (el.getAttribute('style') || '')
      .replace(/\s+/g, '')
      .toLowerCase();

    return (
      style.includes('display:block') ||
      el.matches?.('.katex-display') ||
      !!el.querySelector?.(':scope > .katex-display') ||
      el.getAttribute('display') === 'block' ||
      el.getAttribute('mode') === 'display' ||
      (el.tagName === 'MJX-CONTAINER' && el.getAttribute('display') === 'true')
    );
  }

  function createTeXNode(doc, tex, display) {
    const el = doc.createElement(display ? 'div' : 'span');
    el.className = display ? 'anki-math-block' : 'anki-math-inline';
    el.textContent = display ? `\\[${tex}\\]` : `\\(${tex}\\)`;
    return el;
  }

  function topLevelMatches(root, selector) {
    return Array.from(root.querySelectorAll(selector)).filter((el) => {
      return !el.parentElement?.closest(selector);
    });
  }

  function recoverMath(root, stats) {
    const doc = root.ownerDocument;

    // ChatGPT and any site exposing original TeX directly.
    for (const el of topLevelMatches(root, '[data-math-source]')) {
      if (!el.parentNode) continue;

      const tex = (el.getAttribute('data-math-source') || '').trim();
      if (!tex) continue;

      el.replaceWith(createTeXNode(doc, tex, isDisplayMathElement(el)));
      stats.mathRecovered += 1;
      stats.mathKinds.dataMathSource += 1;
    }

    // Standard KaTeX source annotation.
    const annotations = Array.from(
      root.querySelectorAll(
        'annotation[encoding="application/x-tex"], annotation[encoding="application/tex"]'
      )
    );

    for (const annotation of annotations) {
      if (!annotation.parentNode) continue;

      const tex = (annotation.textContent || '').trim();
      if (!tex) continue;

      const target =
        annotation.closest('.katex-display') ||
        annotation.closest('.katex') ||
        annotation.closest('math');

      if (!target || !target.parentNode) continue;

      target.replaceWith(createTeXNode(doc, tex, isDisplayMathElement(target)));
      stats.mathRecovered += 1;
      stats.mathKinds.katexAnnotation += 1;
    }

    // MathJax v2 source scripts.
    for (const script of Array.from(root.querySelectorAll('script[type^="math/tex"]'))) {
      if (!script.parentNode) continue;

      const tex = (script.textContent || '').trim();
      if (!tex) continue;

      const type = (script.getAttribute('type') || '').toLowerCase();
      const display = type.includes('mode=display');

      script.replaceWith(createTeXNode(doc, tex, display));
      stats.mathRecovered += 1;
      stats.mathKinds.mathJaxScript += 1;
    }

    // aria-label fallback.
    for (const el of Array.from(root.querySelectorAll('[role="math"][aria-label]'))) {
      if (!el.parentNode) continue;

      const tex = (el.getAttribute('aria-label') || '').trim();
      if (!tex) continue;

      el.replaceWith(createTeXNode(doc, tex, isDisplayMathElement(el)));
      stats.mathRecovered += 1;
      stats.mathKinds.ariaLabel += 1;
    }

    // MathML fallback when TeX was unavailable.
    for (const container of Array.from(root.querySelectorAll('mjx-container'))) {
      if (!container.parentNode) continue;

      const math = container.querySelector('mjx-assistive-mml math, math');
      if (!math) continue;

      container.replaceWith(math.cloneNode(true));
      stats.mathKinds.mathMLFallback += 1;
    }
  }

  function languageFromClasses(el) {
    if (!el) return null;

    for (const className of Array.from(el.classList || [])) {
      let m = className.match(/^(?:language|lang)-(.+)$/i);
      if (m) {
        const lang = normalizeLanguage(m[1]);
        if (lang) return lang;
      }

      m = className.match(/^highlight-source-(.+)$/i);
      if (m) {
        const lang = normalizeLanguage(m[1]);
        if (lang) return lang;
      }
    }

    return null;
  }

  function languageFromAttributes(el) {
    if (!el) return null;

    for (const attr of ['data-language', 'data-lang', 'data-code-language', 'data-syntax']) {
      const lang = normalizeLanguage(el.getAttribute?.(attr));
      if (lang) return lang;
    }

    return null;
  }

  function languageFromChatGPTHeader(context, codeNode) {
    if (!context) return null;

    const candidates = [
      context,
      ...Array.from(context.querySelectorAll?.('*') || [])
    ];

    for (const el of candidates) {
      if (el === codeNode || el.closest?.('code')) continue;
      if (codeNode && el.contains?.(codeNode)) continue;

      const text = (el.textContent || '').trim().replace(/\s+/g, ' ');
      if (!text || text.length > 24) continue;

      const lang = normalizeLanguage(text);
      if (lang) return lang;
    }

    return null;
  }

  function detectExplicitLanguage(pre, codeNode, context = pre) {
    let lang =
      languageFromClasses(codeNode) ||
      languageFromAttributes(codeNode) ||
      languageFromClasses(pre) ||
      languageFromAttributes(pre) ||
      languageFromClasses(context) ||
      languageFromAttributes(context);

    if (lang) return lang;

    const metadataRoot = context || pre;

    for (const el of Array.from(
      metadataRoot.querySelectorAll?.(
        '[data-language],[data-lang],[data-code-language],[data-syntax],[class*="language-"],[class*="lang-"],[class*="highlight-source-"]'
      ) || []
    )) {
      lang = languageFromClasses(el) || languageFromAttributes(el);
      if (lang) return lang;
    }

    return languageFromChatGPTHeader(metadataRoot, codeNode);
  }

  function hasProgrammingSignals(text) {
    const t = String(text || '').trim();

    if (!t || t.length < 8) return false;

    const signals = [
      /[{};]/,
      /\b(public|private|protected|class|interface|enum|return|new|extends|implements)\b/,
      /\b(if|else|for|while|switch|case|break|continue|try|catch|finally)\b/,
      /\b(function|const|let|var|async|await|export|import)\b/,
      /\b(def|from|lambda|self|elif|yield)\b/,
      /\b(int|long|double|float|boolean|void|string|char)\b/i,
      /\b(fn|struct|impl|trait|match|mut|crate)\b/,
      /^\s*(SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER|DROP)\b/im,
      /=>/,
      /::/,
      /#include\s*[<"]/,
      /^\s*package\s+[\w.]+/m,
      /^\s*using\s+[\w.]+/m,
      /^\s*class\s+\w+/m,
      /\w+\s*\([^)]*\)\s*\{/
    ];

    return signals.some((re) => re.test(t));
  }

  function inlineStyleForHighlightClasses(classText) {
    const declarations = [];
    const seen = new Set();

    for (const className of String(classText || '').split(/\s+/).filter(Boolean)) {
      const style = HLJS_INLINE_STYLES[className];
      if (!style) continue;

      for (const declaration of style.split(';')) {
        if (!declaration || seen.has(declaration)) continue;
        seen.add(declaration);
        declarations.push(declaration);
      }
    }

    return declarations.join(';');
  }

  function bakeHighlightStyles(highlightedHtml) {
    return String(highlightedHtml || '').replace(
      /<span class="([^"]+)">/g,
      (_, classText) => {
        const style = inlineStyleForHighlightClasses(classText);
        return style ? `<span style="${style}">` : '<span>';
      }
    );
  }

  function highlightCode(text, explicitLanguage) {
    const hljs = getHLJS();

    if (!hljs) {
      return {
        highlighted: false,
        language: explicitLanguage || null,
        html: null,
        relevance: 0
      };
    }

    if (explicitLanguage && hljs.getLanguage(explicitLanguage)) {
      try {
        const result = hljs.highlight(text, {
          language: explicitLanguage,
          ignoreIllegals: true
        });

        return {
          highlighted: true,
          language: explicitLanguage,
          html: bakeHighlightStyles(result.value),
          relevance: result.relevance || 0
        };
      } catch (_) {}
    }

    if (!hasProgrammingSignals(text)) {
      return {
        highlighted: false,
        language: explicitLanguage || null,
        html: null,
        relevance: 0
      };
    }

    try {
      const subset = HIGHLIGHT_LANGUAGES.filter((lang) => !!hljs.getLanguage(lang));
      const result = hljs.highlightAuto(text, subset);

      if (
        !result.language ||
        (result.relevance || 0) < CONFIG.autoDetectMinRelevance
      ) {
        return {
          highlighted: false,
          language: null,
          html: null,
          relevance: result.relevance || 0
        };
      }

      return {
        highlighted: true,
        language: result.language,
        html: bakeHighlightStyles(result.value),
        relevance: result.relevance || 0
      };
    } catch (_) {
      return {
        highlighted: false,
        language: null,
        html: null,
        relevance: 0
      };
    }
  }

  function createCodeCard(doc, text, result) {
    const card = doc.createElement('div');
    card.className = 'anki-code-card';
    card.setAttribute('style', CODE_CARD_STYLE);

    const header = doc.createElement('div');
    header.className = 'anki-code-header';
    header.setAttribute('style', CODE_HEADER_STYLE);

    const icon = doc.createElement('span');
    icon.className = 'anki-code-icon';
    icon.setAttribute('style', CODE_ICON_STYLE);
    icon.textContent = '</>';

    const label = doc.createElement('span');
    label.className = 'anki-code-language';
    label.textContent = languageLabel(result.language);

    header.appendChild(icon);
    header.appendChild(label);

    const pre = doc.createElement('pre');
    pre.className = 'anki-code-pre';
    pre.setAttribute('style', CODE_PRE_STYLE);

    const code = doc.createElement('code');
    code.className = result.highlighted
      ? `anki-code hljs language-${result.language}`
      : 'anki-code';
    code.setAttribute('style', CODE_INLINE_STYLE);

    if (result.highlighted && result.html) {
      code.innerHTML = result.html;
    } else {
      code.textContent = text;
    }

    pre.appendChild(code);
    const marker = doc.createElement('a');
    marker.href = 'anki-copy://v8/code-card'; marker.textContent = '\u2063';
    card.append(marker, header, pre);

    return card;
  }

  function createPlainPre(doc, text) {
    const pre = doc.createElement('pre');
    pre.className = 'anki-pre-block';
    pre.setAttribute('style', PLAIN_PRE_STYLE);

    const code = doc.createElement('code');
    code.className = 'anki-plain-code';
    code.setAttribute('style', CODE_INLINE_STYLE);
    code.textContent = text;

    pre.appendChild(code);
    return pre;
  }

  function getStandaloneCodeLine(block) {
    if (!block || block.nodeType !== Node.ELEMENT_NODE) return null;
    if (!['P', 'DIV', 'PRE'].includes(block.tagName)) return null;
    if (block.querySelector('img, picture, svg, math, table, ul, ol, blockquote, hr, br')) return null;

    if (block.tagName === 'PRE') {
      if (block.querySelector('pre') || /\n/.test(block.textContent || '')) return null;
    } else {
      if (block.querySelector('p, div, pre')) return null;
      if (!block.querySelector('code')) return null;

      const walker = block.ownerDocument.createTreeWalker(block, NodeFilter.SHOW_TEXT);
      let textNode;
      while ((textNode = walker.nextNode())) {
        if (textNode.parentElement?.closest('code')) continue;
        if ((textNode.nodeValue || '').replace(/[\u200B\u2060\uFEFF]/g, '').trim()) return null;
      }
    }

    const text = String(block.textContent || '')
      .replace(/\r\n?/g, '\n')
      .replace(/[\u200B\u2060\uFEFF]/g, '')
      .replace(/\n+$/g, '');
    return text.trim() ? text : null;
  }

  function groupAdjacentCodeLines(root) {
    const doc = root.ownerDocument;
    const parents = [root, ...root.querySelectorAll('*')];

    for (const parent of parents) {
      const nodes = Array.from(parent.childNodes);
      for (let i = 0; i < nodes.length;) {
        const firstLine = getStandaloneCodeLine(nodes[i]);
        if (firstLine === null) {
          i += 1;
          continue;
        }

        const groupedNodes = [nodes[i]];
        const lines = [firstLine];
        let j = i + 1;

        while (j < nodes.length) {
          const whitespace = [];
          while (j < nodes.length && nodes[j].nodeType === Node.TEXT_NODE && !(nodes[j].nodeValue || '').trim()) {
            whitespace.push(nodes[j]);
            j += 1;
          }

          const nextLine = getStandaloneCodeLine(nodes[j]);
          if (nextLine === null) break;
          groupedNodes.push(...whitespace, nodes[j]);
          lines.push(nextLine);
          j += 1;
        }

        if (lines.length < 2) {
          i += 1;
          continue;
        }

        const pre = doc.createElement('pre');
        pre.textContent = lines.join('\n');
        parent.insertBefore(pre, nodes[i]);
        groupedNodes.forEach((node) => node.remove());
        i = j;
      }
    }
  }

  function cleanCodeBlocks(root, stats) {
    const doc = root.ownerDocument;

    // ChatGPT has an outer PRE containing UI wrappers and an inner PRE/CODE.
    // Processing only outermost PRE nodes lets us replace the entire UI shell.
    const outerPre = Array.from(root.querySelectorAll('pre')).filter(
      (pre) => !pre.parentElement?.closest('pre')
    );

    for (const pre of outerPre) {
      if (!pre.parentNode) continue;

      const codeNodes = Array.from(pre.querySelectorAll('code'));
      const codeNode = codeNodes.length ? codeNodes[codeNodes.length - 1] : null;

      let text = codeNode ? codeNode.textContent : pre.textContent;

      text = String(text || '').replace(/\r\n?/g, '\n');

      const shell = findCodeShellFromElement(pre) || pre;
      const explicitLanguage = detectExplicitLanguage(pre, codeNode, shell);
      const result = codeFormatting(codeNode || pre, text, explicitLanguage);
      if (!result.highlighted && (explicitLanguage || hasProgrammingSignals(text) || codeNode))
        stats.withoutColors = true;
      const replacementTarget = shell.parentNode ? shell : pre;

      if (result.language) {
        replacementTarget.replaceWith(createCodeCard(doc, text, result));

        stats.codeBlocks += 1;
        stats.codeCards += 1;
        if (result.highlighted) stats.codeBlocksHighlighted += 1;
        if (explicitLanguage) stats.codeLanguagesExplicit += 1;
        else stats.codeLanguagesAutoDetected += 1;

        stats.detectedLanguages[result.language] =
          (stats.detectedLanguages[result.language] || 0) + 1;
      } else {
        replacementTarget.replaceWith(createPlainPre(doc, text));

        stats.codeBlocks += 1;
        stats.plainPreBlocks += 1;
      }
    }
  }

  const NOISE_SELECTOR = [
    'script:not([type^="math/tex"])',
    'style',
    'noscript',
    'button',
    'input',
    'textarea',
    'select',
    'option',
    'iframe',
    'canvas',
    'svg',
    '[role="button"]',
    '[role="menu"]',
    '[role="dialog"]',
    '[aria-hidden="true"]'
  ].join(',');

  function removeNoise(root) {
    // ChatGPT can wrap generated images in a button used to open its viewer.
    // Remove that control but keep the image as inert Anki content.
    for (const control of Array.from(root.querySelectorAll('button, [role="button"]'))) {
      if (!control.parentNode || !control.querySelector('img, picture img')) continue;

      const images = Array.from(control.querySelectorAll('img'));
      if (!images.length) continue;
      const fragment = root.ownerDocument.createDocumentFragment();
      for (const image of images) fragment.appendChild(image);
      control.replaceWith(fragment);
    }
    for (const el of Array.from(root.querySelectorAll(NOISE_SELECTOR))) {
      el.remove();
    }
  }

  function normalizeTextNodes(root) {
    const walker = root.ownerDocument.createTreeWalker(
      root,
      NodeFilter.SHOW_TEXT
    );

    let node;

    while ((node = walker.nextNode())) {
      const parent = node.parentElement;

      if (parent?.closest('pre, code')) continue;

      node.nodeValue = String(node.nodeValue || '')
        .replace(/[\u200B\u2060\uFEFF]/g, '')
        .replace(/\u00A0/g, ' ');
    }
  }

  function absolutizeUrls(root) {
    for (const link of Array.from(root.querySelectorAll('a[href]'))) {
      try { link.setAttribute('href', link.href); } catch (_) {}
    }

    for (const img of Array.from(root.querySelectorAll('img[src]'))) {
      try { img.setAttribute('src', img.src); } catch (_) {}
    }
  }

  function stripAttributes(root) {
    const allowedByTag = {
      A: new Set(['href', 'title']),
      IMG: new Set(['src', 'alt', 'title', 'width', 'height']),
      TH: new Set(['colspan', 'rowspan', 'scope']),
      TD: new Set(['colspan', 'rowspan']),
      OL: new Set(['start', 'type']),
      LI: new Set(['value']),
      DETAILS: new Set(['open'])
    };

    for (const el of Array.from(root.querySelectorAll('*'))) {
      // Keep MathML untouched.
      if (el.matches('math, math *')) continue;

      const allowed = allowedByTag[el.tagName] || new Set();

      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();

        if (name === 'class') {
          const kept = String(attr.value || '')
            .split(/\s+/)
            .filter((c) =>
              c.startsWith('anki-') ||
              c === 'hljs' ||
              c.startsWith('language-')
            );

          if (kept.length) el.setAttribute('class', kept.join(' '));
          else el.removeAttribute('class');

          continue;
        }

        // Preserve only inline styles generated by this userscript.
        if (
          name === 'style' &&
          (
            el.closest?.('.anki-static-visual, .anki-viz-grid, .anki-viz-box, .anki-viz-row') ||
            el.closest?.('.anki-code-card') ||
            el.closest?.('.anki-pre-block') ||
            el.classList?.contains('anki-code-card') ||
            el.classList?.contains('anki-pre-block') ||
            el.closest?.('.anki-code') ||
            el.closest?.('.anki-plain-code')
          )
        ) {
          continue;
        }

        if (name === 'dir' || name === 'lang' || allowed.has(name)) {
          continue;
        }

        el.removeAttribute(attr.name);
      }

      if (el.tagName === 'A') {
        const href = el.getAttribute('href');
        if (href && /^javascript:/i.test(href.trim())) {
          el.removeAttribute('href');
        }
      }
    }
  }

  function removeEmptyWrappers(root) {
    for (const el of Array.from(root.querySelectorAll('span, div')).reverse()) {
      if (!el.parentNode) continue;
      if (el.closest('.anki-static-visual')) continue;

      if (
        el.classList.contains('anki-math-block') ||
        el.classList.contains('anki-math-inline') ||
        el.classList.contains('anki-code-card') ||
        el.classList.contains('anki-code-header')
      ) {
        continue;
      }

      if (
        el.querySelector(
          'img,br,hr,table,pre,math,ul,ol,blockquote,.anki-code-card'
        )
      ) {
        continue;
      }

      if ((el.textContent || '').trim() === '' && el.children.length === 0) {
        el.remove();
      }
    }
  }


  // Convert DIL's CSS-dependent markup before stripping site attributes.
  // Tables and semantic text survive Anki's editor better than site grid classes.
  function normalizeVisualizations(root) {
    const doc = root.ownerDocument;
    function marker(target, kind) {
      const link = doc.createElement('a');
      link.href = 'anki-copy://v7/' + kind;
      link.textContent = '\u2063';
      target.prepend(link);
    }
    for (const el of root.querySelectorAll('[data-d-default-strong], [data-d-default-emphasis]')) {
      const semantic = doc.createElement(el.hasAttribute('data-d-default-strong') ? 'strong' : 'em');
      semantic.append(...el.childNodes);
      el.replaceWith(semantic);
    }
    for (const el of root.querySelectorAll('[data-d-component="text"], [data-d-component="caption"]')) {
      if (['semibold', 'bold'].includes(el.getAttribute('data-d-weight'))) {
        const strong = doc.createElement('strong');
        strong.append(...el.childNodes);
        el.append(strong);
      }
    }
    for (const control of root.querySelectorAll('[data-d-component="date-picker"]')) {
      const value = doc.createElement('span'); value.textContent = control.textContent.trim(); control.replaceWith(value);
    }
    for (const svg of root.querySelectorAll('svg:not(svg svg)')) {
      if (svg.closest('button,[role="button"]') || svg.matches('[data-d-component="icon"]')) {svg.remove();continue;}
      // SVG is embedded as an image, never executable field markup.
      const clone = svg.cloneNode(true);
      for (const bad of clone.querySelectorAll('script,foreignObject,iframe,object,embed')) bad.remove();
      for (const el of [clone, ...clone.querySelectorAll('*')]) {
        for (const attr of [...el.attributes]) {
          if (/^on/i.test(attr.name) || /^(?:href|xlink:href)$/i.test(attr.name) && !attr.value.startsWith('#')) el.removeAttribute(attr.name);
        }
      }
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      clone.setAttribute('color', '#171717');
      const image = doc.createElement('img');
      image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(clone));
      image.alt = [...clone.querySelectorAll('text')].map(el => el.textContent.trim()).join(' ') || 'Diagram';
      image.className = 'anki-viz-image';
      svg.replaceWith(image);
    }
    for (const image of root.querySelectorAll('img[src^="data:image/svg+xml"]')) {
      image.classList.add('anki-viz-image');
      // The archive contains viewport-sized width/height attributes. The SVG's
      // own viewBox is the intrinsic aspect ratio; let card CSS size the image.
      image.removeAttribute('width');
      image.removeAttribute('height');
      if (!image.alt) {
        try {
          const src = image.getAttribute('src');
          const split = src.indexOf(',');
          const xml = /;base64/i.test(src.slice(0, split)) ? atob(src.slice(split + 1)) : decodeURIComponent(src.slice(split + 1));
          const parsed = new DOMParser().parseFromString(xml, 'image/svg+xml');
          image.alt = [...parsed.querySelectorAll('text')].map(el => el.textContent.trim()).join(' ') || 'Diagram';
        } catch (_) { image.alt = 'Diagram'; }
      }
    }
    for (const box of root.querySelectorAll('[data-d-component="box"][data-d-has-border]')) {
      const selected = /(?:success|rgba\(16,\s*185,\s*129)/i.test(box.getAttribute('style') || '');
      box.classList.add('anki-viz-box');
      if (selected) box.classList.add('anki-viz-selected');
      marker(box, selected ? 'selected-box' : 'box');
      box.setAttribute('style', 'box-sizing:border-box;border:1px solid ' + (selected ? '#10b981' : '#dedede') +
        ';border-radius:10px;padding:12px;margin:12px 0;background:' + (selected ? 'rgba(16, 185, 129, 0.12)' : '#fafafa') +
        ';color:#171717;' + (box.getAttribute('data-d-align') === 'center' ? 'text-align:center;' : ''));
    }
    for (const row of root.querySelectorAll('[data-d-component="row"]')) {
      row.classList.add('anki-viz-row');
      marker(row, 'row');
      row.setAttribute('style', 'display:flex;align-items:flex-start;gap:8px;margin:8px 0;');
    }
    for (const grid of [...root.querySelectorAll('[data-d-component="grid"]')].reverse()) {
      // Only normalize the regular, auto-placed grids used by this response.
      // Preserve the original number of columns; five buckets per row here.
      const columns = (grid.getAttribute('style') || '').match(/grid-template-columns:\s*repeat\(\s*(\d+)\s*,/i);
      const count = Math.max(1, Math.min(12, Number(columns?.[1]) || (grid.style.gridTemplateColumns.trim().split(/\s+/).filter(Boolean).length) || 1));
      const items = [...grid.children];
      const table = doc.createElement('table');
      table.className = 'anki-viz-grid';
      table.setAttribute('style', 'width:100%;table-layout:fixed;border-collapse:separate;border-spacing:4px;margin:8px 0;');
      const body = table.createTBody();
      items.forEach((item, index) => {
        const tr = index % count === 0 ? body.insertRow() : body.lastElementChild;
        const cell = tr.insertCell();
        cell.setAttribute('style', 'padding:0;border:0;vertical-align:top;text-align:center;');
        cell.append(item);
      });
      const wrapper = doc.createElement('div');
      wrapper.className = 'anki-viz-grid-wrap';
      wrapper.append(table);
      marker(wrapper, 'grid');
      grid.replaceWith(wrapper);
    }
    for (const divider of root.querySelectorAll('[data-d-component="divider"]')) divider.replaceWith(doc.createElement('hr'));
    for (const table of root.querySelectorAll('[data-d-component="table"]')) table.classList.add('anki-table-wrap');
  }

  function normalizeFragment(root, stats) {
    for (const item of root.querySelectorAll('[data-d-component="carousel-item"]')) {
      item.removeAttribute('aria-hidden'); item.style.cssText='display:block;position:static;transform:none;width:100%;';
      item.querySelectorAll('[aria-hidden]').forEach(el=>el.removeAttribute('aria-hidden'));
    }
    recoverMath(root, stats);
    groupAdjacentCodeLines(root);
    cleanCodeBlocks(root, stats);
    normalizeVisualizations(root);
    for (const el of root.querySelectorAll('.anki-static-visual')) {
      if (el.closest('svg') || ['IMG','TABLE','THEAD','TBODY','TFOOT','TR'].includes(el.tagName)) continue;
      const properties=['background-color','color','text-align','font-weight'];
      const data={}; for (const key of properties) if(el.style.getPropertyValue(key)) data[key]=el.style.getPropertyValue(key);
      if(Object.keys(data).length){const marker=document.createElement('a');marker.href='anki-copy://v8/style/'+encodeURIComponent(JSON.stringify(data));marker.textContent='\u2063';el.prepend(marker);}
    }
    removeNoise(root);
    normalizeTextNodes(root);
    absolutizeUrls(root);
    stripAttributes(root);
    removeEmptyWrappers(root);
  }

  function fragmentToPlainText(root) {
    const clone = root.cloneNode(true);

    const blockTags = new Set([
      'P', 'DIV', 'PRE', 'BLOCKQUOTE', 'LI',
      'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
      'TR', 'UL', 'OL', 'TABLE', 'HR', 'FIGURE'
    ]);

    let output = '';

    function walk(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        output += node.nodeValue || '';
        return;
      }

      if (node.nodeType !== Node.ELEMENT_NODE) return;

      if (node.tagName === 'BR') {
        output += '\n';
        return;
      }

      const isBlock = blockTags.has(node.tagName);

      if (isBlock && output && !output.endsWith('\n')) output += '\n';

      for (const child of node.childNodes) walk(child);

      if (isBlock && !output.endsWith('\n')) output += '\n';
    }

    walk(clone);

    return output
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function createStats() {
    return {
      mathRecovered: 0,
      mathKinds: {
        dataMathSource: 0,
        katexAnnotation: 0,
        mathJaxScript: 0,
        ariaLabel: 0,
        mathMLFallback: 0
      },
      codeBlocks: 0,
      codeCards: 0,
      plainPreBlocks: 0,
      codeBlocksHighlighted: 0,
      codeLanguagesExplicit: 0,
      codeLanguagesAutoDetected: 0,
      detectedLanguages: {}
    };
  }

  function transformHtml(html) {
    const container = document.createElement('div');
    container.innerHTML = String(html || '');

    const stats = createStats();
    normalizeFragment(container, stats);

    return {
      html: container.innerHTML.trim(),
      text: fragmentToPlainText(container).replace(/\u2063/g, ''),
      stats
    };
  }

  function buildPayloadFromSelection() {
    const range = getExpandedSelectionRange();

    if (!range) {
      throw new Error('Select some content first.');
    }

    return payloadFromRange(range);
  }

  function cloneSelectionFragment(range) {
    const root = document.createElement('div');
    // Pair clones with live elements while computed styles and canvas pixels exist.
    const sources = [...document.querySelectorAll('img, [data-d-component], canvas, svg, svg *, [data-d-component] *, .recharts-wrapper, .recharts-wrapper *, input,textarea,select,[role=slider],[role=radio],[role=checkbox]')]
      .filter(el => { try { return range.intersectsNode(el); } catch (_) { return false; } });
    const previous = sources.map(el => el.getAttribute('data-anki-source-id'));
    let fragment;
    try {
      sources.forEach((el, i) => el.setAttribute('data-anki-source-id', String(i)));
      fragment = range.cloneContents();
    } finally {
      sources.forEach((el, i) => previous[i] === null ? el.removeAttribute('data-anki-source-id') : el.setAttribute('data-anki-source-id', previous[i]));
    }
    const visualSelector = '.recharts-wrapper, [data-d-component="svg"], [data-d-component="box"][data-d-has-border]';
    const eligible = sources.filter(el => el.matches(visualSelector) && !el.matches('[data-d-component="svg"]') && (el.matches('.recharts-wrapper') || el.querySelector('svg,[style*="position: absolute"],[style*="height:"]')) && !el.querySelector('img,input,textarea,select,[role="slider"],[role="radio"],[role="checkbox"],[data-d-component="table"]'));
    const visuals = eligible.filter(el => !eligible.some(parent => parent !== el && parent.contains(el)));
    for (const copy of fragment.querySelectorAll('[data-anki-source-id]')) {
      const live = sources[Number(copy.getAttribute('data-anki-source-id'))];
      copy.removeAttribute('data-anki-source-id');
      if (!live) continue;
      // Resolve each original image by its own source ID. Snapshot and canvas
      // replacements insert extra IMG nodes, so positional pairing is unsafe.
      if (live instanceof HTMLImageElement && copy instanceof HTMLImageElement) {
        const source = live.currentSrc || (live.getAttribute('src') && live.src)
          || live.getAttribute('data-src');
        if (source) copy.setAttribute('src', source);
        copy.removeAttribute('srcset');
        copy.removeAttribute('sizes');
        const rect = live.getBoundingClientRect();
        if (rect.width && rect.height) {
          copy.width = Math.ceil(rect.width);
          copy.height = Math.ceil(rect.height);
        }
        continue;
      }
      if (visuals.includes(live)) {
        if (typeof captureCanvas !== 'function') throw new Error('Visual capture library unavailable. Reload the page with V8 enabled.');
        const id = String(++snapshotId);
        const rect = live.getBoundingClientRect();
        const promise = snapshotQueue.catch(()=>{}).then(() => captureVisual(live));
        snapshotQueue = promise;
        promise.catch(()=>{}); snapshots.set(id,promise);
        const image = document.createElement('img'); image.src = 'anki-snapshot:' + id; image.alt = live.innerText.trim().slice(0,500) || 'Visual snapshot'; image.width=Math.ceil(rect.width); copy.replaceWith(image); continue;
      }
      if (!fragment.contains(copy)) continue;
      const visual = live.closest('[data-d-component="grid"], [data-d-component="box"], [data-d-component="row"], [data-d-component="svg"]');
      if (!visual && live.tagName !== 'CANVAS' && !live.closest('svg') && !live.matches('input,textarea,select,[role=slider],[role=radio],[role=checkbox]')) continue;
      // Preserve values that cloneContents does not serialize (typed inputs,
      // selected options, and ARIA widgets) before controls are removed.
      if (live.matches('input, textarea, select, [role="checkbox"], [role="radio"], [role="slider"]')) {
        const value = live.matches('select') ? [...live.selectedOptions].map(o => o.textContent).join(', ')
          : live.matches('input[type="checkbox"], input[type="radio"]') ? (live.checked ? '☑' : '☐')
          : live.matches('[role="checkbox"], [role="radio"]') ? (live.getAttribute('aria-checked') === 'true' ? '☑' : '☐')
          : live.matches('[role="slider"]') ? (live.getAttribute('aria-valuetext') || live.getAttribute('aria-valuenow') || '')
          : live.value;
        const replacement = document.createElement('span');
        replacement.className = 'anki-static-visual';
        replacement.textContent = String(value ?? '');
        replacement.style.cssText = 'display:inline-block;padding:4px 8px;border:1px solid #bbb;border-radius:4px;color:#171717;background:#fafafa;';
        copy.replaceWith(replacement);
        continue;
      }
      copy.classList.add('anki-static-visual');
      const computed = getComputedStyle(live);
      for (const property of ['display','grid-template-columns','gap','background-color','color','border','border-radius','padding','text-align','font-weight','width','height']) {
        // Resolve CSS variables on the live page; omit animations and positioning
        // relative to the browser viewport in the exported, inert snapshot.
        if (property.startsWith('--') || /^(animation|transition|cursor|caret)/.test(property)) continue;
        const value = computed.getPropertyValue(property);
        if (value) copy.style.setProperty(property, value);
      }
      const tableDisplay = {'table':'table','table-row':'table-row','table-cell':'table-cell'}[live.getAttribute('data-d-component')];
      if (tableDisplay) copy.style.display = tableDisplay;
      copy.style.setProperty('animation', 'none');
      copy.style.setProperty('transition', 'none');
      if (['fixed', 'sticky'].includes(computed.position)) copy.style.position = 'static';

      if (live.tagName === 'CANVAS') {
        try {
          const image = document.createElement('img');
          image.src = live.toDataURL('image/png');
          image.alt = live.getAttribute('aria-label') || 'Visual snapshot';
          image.setAttribute('style', copy.getAttribute('style') || '');
          image.className = 'anki-static-visual';
          copy.replaceWith(image);
        } catch (_) {
          copy.replaceWith(document.createTextNode('[Canvas snapshot unavailable: browser blocked pixel access]'));
        }
      }
    }
    let ancestor = asElement(range.commonAncestorContainer);
    const semantic = 'code, p, h1, h2, h3, h4, h5, h6, strong, em, b, i, s, del, u, mark, sub, sup, a, li, ul, ol, table, thead, tbody, tfoot, tr, td, th, blockquote, figure, figcaption, details, summary';

    // A partial Range omits both its common ancestor and the live context that
    // resolves responsive images and CSS-dependent ChatGPT SVG diagrams.
    while (ancestor && ancestor.matches(semantic)) {
      const wrapper = ancestor.cloneNode(false);
      wrapper.appendChild(fragment);
      fragment = wrapper;
      if (ancestor.matches('code, table, blockquote, figure, details')) break;
      ancestor = ancestor.parentElement;
    }
    root.appendChild(fragment);
    // Freeze the selected responsive source before exporting.
    for (const picture of root.querySelectorAll('picture')) {
      if (picture.querySelector('img')) picture.replaceWith(...picture.querySelectorAll('img'));
    }

    const intersects = (node) => {
      try { return range.intersectsNode(node); } catch (_) { return false; }
    };

    const liveSVGs = Array.from(document.querySelectorAll('svg')).filter(intersects);
    Array.from(root.querySelectorAll('svg')).forEach((copy, index) => {
      const original = liveSVGs[index];
      if (!original) return;
      const rect = original.getBoundingClientRect();
      if (rect.width && rect.height) {
        copy.setAttribute('width', String(Math.ceil(rect.width)));
        copy.setAttribute('height', String(Math.ceil(rect.height)));
      }
      const liveNodes = [original, ...original.querySelectorAll('*')];
      [copy, ...copy.querySelectorAll('*')].forEach((node, childIndex) => {
        const live = liveNodes[childIndex];
        if (!live) return;
        const computed = getComputedStyle(live);
        for (const property of [
          'color', 'fill', 'stroke', 'stroke-width', 'stroke-opacity',
          'fill-opacity', 'opacity', 'font-family', 'font-size', 'font-weight',
          'text-anchor', 'stop-color', 'stop-opacity', 'background-color',
          'white-space', 'line-height', 'text-align'
        ]) {
          const value = computed.getPropertyValue(property);
          if (value) node.style.setProperty(property, value);
        }
      });
    });

    // Anki's editor preserves semantic tables more reliably than CSS display:table.
    for (const liveCopy of [...root.querySelectorAll('.anki-static-visual')].reverse()) {
      const display = liveCopy.style.display;
      const tag = {'table':'table', 'table-row':'tr', 'table-cell':'td'}[display];
      if (!tag || liveCopy.tagName.toLowerCase() === tag) continue;
      const replacement = document.createElement(tag);
      for (const attr of [...liveCopy.attributes]) replacement.setAttribute(attr.name, attr.value);
      replacement.append(...liveCopy.childNodes);
      liveCopy.replaceWith(replacement);
    }
    return root;
  }


  async function prepareClipboardPayload(payload) {
    const root = document.createElement('div');
    root.innerHTML = payload.html;
    const supportedDataImage = /^data:image\/(?:png|jpe?g|gif);base64,/i;

    async function toDataUrl(blob) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error || new Error('Could not read image data.'));
        reader.readAsDataURL(blob);
      });
    }

    async function fetchImage(source) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), CONFIG.mediaTimeoutMs);
      try {
        const response = await fetch(source, {
          signal: controller.signal,
          credentials: 'same-origin'
        });
        if (!response.ok) throw new Error(`Image request failed (HTTP ${response.status}).`);
        const blob = await response.blob();
        if (!/^image\//i.test(blob.type) && blob.type !== 'application/octet-stream') throw new Error('The selected media is not an image.');
        return blob;
      } finally {
        clearTimeout(timer);
      }
    }

    async function rasterize(source) {
      const image = new Image();
      image.src = source;
      try { await image.decode(); }
      catch (_) { throw new Error('Could not render a selected image. Nothing was copied.'); }

      const naturalWidth = Math.max(image.naturalWidth, 1);
      const naturalHeight = Math.max(image.naturalHeight, 1);
      const scale = Math.min(
        Math.max(1, 1536 / naturalWidth),
        2048 / Math.max(naturalWidth, naturalHeight),
        Math.sqrt(CONFIG.maxImagePixels / (naturalWidth * naturalHeight))
      );
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(naturalHeight * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Could not create an image for Anki.');
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return {
        src: canvas.toDataURL('image/png'),
        width: naturalWidth,
        height: naturalHeight
      };
    }

    for (const img of root.querySelectorAll('img')) {
      const source = img.getAttribute('src') || img.src;
      if (source.startsWith('anki-snapshot:')) {
        const id=source.slice(14); const pending=snapshots.get(id);
        if (!pending) throw new Error('Visual snapshot expired; select the content again.');
        img.src=await pending; snapshots.delete(id); continue;
      }
      if (!source) throw new Error(`An image${img.alt ? ` (${img.alt})` : ''} has no source.`);
      if (supportedDataImage.test(source)) continue;

      try {
        if (/^data:image\/(?:webp|avif|bmp);base64,/i.test(source)) {
          img.src = (await rasterize(source)).src;
          continue;
        }
        // ChatGPT applies a strict connect-src policy that blocks fetch(data:).
        // Inline SVG diagrams can be decoded and rasterized directly without
        // making a network request, so keep them out of the fetch path.
        if (/^data:image\/svg\+xml(?:[;,])/i.test(source)) {
          const portable = await rasterize(source);
          img.src = portable.src;
          img.setAttribute('width', String(portable.width));
          img.setAttribute('height', String(portable.height));
          continue;
        }

        const blob = await fetchImage(source);
        if (/^image\/(?:png|jpe?g|gif)$/i.test(blob.type)) {
          img.src = await toDataUrl(blob);
        } else {
          const objectUrl = URL.createObjectURL(blob);
          try {
            const portable = await rasterize(objectUrl);
            img.src = portable.src;
            img.setAttribute('width', String(portable.width));
            img.setAttribute('height', String(portable.height));
          } finally {
            URL.revokeObjectURL(objectUrl);
          }
        }
      } catch (error) {
        const label = img.alt ? ` “${img.alt}”` : '';
        throw new Error(`Could not embed image${label} for Anki: ${error.message}`);
      }
    }
    return { ...payload, html: root.innerHTML };
  }

  async function writeClipboard(payload) {
    const readyPayload = Promise.resolve(payload);
    // Direct Clipboard API avoids ChatGPT's native copy handler.
    if (
      navigator.clipboard &&
      typeof navigator.clipboard.write === 'function' &&
      typeof ClipboardItem !== 'undefined'
    ) {
      try {
        const item = new ClipboardItem({
          'text/html': readyPayload.then(value => new Blob([value.html], { type: 'text/html' })),
          'text/plain': readyPayload.then(value => new Blob([value.text], { type: 'text/plain' }))
        });

        await navigator.clipboard.write([item]);
        return true;
      } catch (error) {
        if (CONFIG.debug) {
          console.warn('[Copy for Anki] direct clipboard failed', error);
        }
      }
    }

    payload = await readyPayload;

    // Fallback for browsers where direct Clipboard API is unavailable.
    let wrote = false;

    const handler = (event) => {
      if (!event.clipboardData) return;

      event.preventDefault();
      event.stopImmediatePropagation();
      event.clipboardData.clearData();
      event.clipboardData.setData('text/html', payload.html);
      event.clipboardData.setData('text/plain', payload.text);
      wrote = true;
    };

    window.addEventListener('copy', handler, true);

    try {
      document.execCommand('copy');
    } finally {
      window.removeEventListener('copy', handler, true);
    }

    if (!wrote) {
      throw new Error('Could not write rich HTML to the clipboard.');
    }

    return true;
  }

  function showToast(message, success = true) {
    if (!CONFIG.showToast) return;

    document.getElementById('__anki_copy_toast')?.remove();

    const toast = document.createElement('div');
    toast.id = '__anki_copy_toast';
    toast.textContent = message;

    Object.assign(toast.style, {
      position: 'fixed',
      right: '18px',
      bottom: '18px',
      zIndex: '2147483647',
      padding: '10px 14px',
      borderRadius: '10px',
      background: success
        ? 'rgba(31, 122, 79, .97)'
        : 'rgba(180, 45, 45, .97)',
      color: '#fff',
      font: '600 13px/1.35 -apple-system,BlinkMacSystemFont,Segoe UI,sans-serif',
      boxShadow: '0 5px 18px rgba(0,0,0,.22)',
      pointerEvents: 'none'
    });

    document.documentElement.appendChild(toast);
    setTimeout(() => toast.remove(), 2100);
  }

  async function copySelectionForAnki() {
    try {
      // Finish capture before changing the clipboard.
      const readyPayload = prepareClipboardPayload(buildPayloadFromSelection());
      await writeClipboard(await readyPayload);
      const payload = await readyPayload;

      showToast(payload.stats.withoutColors ? 'Copied without syntax colors' : 'Copied for Anki');

      console.log('[Copy for Anki] Copied', payload.stats);
      return payload;
    } catch (error) {
      console.error('[Copy for Anki]', error);
      showToast(error?.message || 'Copy failed.', false);
      return null;
    }
  }

  const collectorItems = [];
  let collectorPanelRoot = null;

  function renderCollectorPanel() {
    if (!collectorPanelRoot) return;
    const count = collectorPanelRoot.querySelector('[data-count]');
    const copyButton = collectorPanelRoot.querySelector('[data-action="copy-combined"]');
    const clearButton = collectorPanelRoot.querySelector('[data-action="clear"]');
    const list = collectorPanelRoot.querySelector('[data-items]');
    count.textContent = String(collectorItems.length);
    copyButton.disabled = collectorItems.length === 0;
    clearButton.disabled = collectorItems.length === 0;
    list.replaceChildren();

    if (!collectorItems.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'Select content, then add it here.';
      list.appendChild(empty);
      return;
    }

    collectorItems.forEach((item, index) => {
      const row = document.createElement('div');
      row.className = 'item';
      const label = document.createElement('span');
      label.textContent = `${index + 1}. ${item.text.split(/\s+/).filter(Boolean).join(' ').slice(0, 64) || 'Image selection'}`;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = '×';
      remove.setAttribute('aria-label', `Remove selection ${index + 1}`);
      remove.dataset.removeIndex = String(index);
      row.append(label, remove);
      list.appendChild(row);
    });
  }

  function mountCollectorPanel() {
    if (document.querySelector('[data-anki-copy-ui]')) return;
    const host = document.createElement('div');
    host.dataset.ankiCopyUi = 'true';
    const root = collectorPanelRoot = host.attachShadow({mode:'open'});
    root.innerHTML = `<style>
      :host{all:initial;position:fixed;z-index:2147483646;font:14px/1.4 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;color-scheme:light dark;--paper:rgba(255,255,255,.97);--ink:#1c1c1e;--muted:#606068;--soft:#f2f2f7;--line:#0001;--accent:#0665d6;color:var(--ink)}
      @media(prefers-color-scheme:dark){:host{--paper:#242426fa;--ink:#fafafa;--muted:#c2c2ca;--soft:#37373b;--line:#fff2;--accent:#176cd7}}
      *{box-sizing:border-box} [hidden]{display:none!important}
      section,#open{background:var(--paper);border:1px solid var(--line);box-shadow:0 4px 18px #0002,0 1px 3px #0001;backdrop-filter:blur(22px)}
      section{position:absolute;padding:14px;width:min(292px,calc(100vw - 24px));border-radius:21px;overflow:auto;overscroll-behavior:contain}
      header,.item,.row,summary,button{display:flex;align-items:center;gap:8px}
      header{padding:0 0 11px 4px;font-size:16px;letter-spacing:-.35px}
      b,.item span,.row button{flex:1;min-width:0}
      button,select,summary{font:inherit;color:inherit;cursor:pointer;border:0;border-radius:11px;padding:9px 11px;background:transparent}
      button{justify-content:center;font-weight:500}
      button:hover,summary:hover,select,.row button,header button{background:var(--soft)}
      button:hover{filter:brightness(.94)}button:disabled{opacity:.48;cursor:default}
      :focus-visible{outline:3px solid #4295ff;outline-offset:1px}
      #open{border-radius:24px;padding:9px 15px 9px 11px;font-size:15px;touch-action:none;user-select:none}
      #open svg{color:#2380ef} header button,.item button{border-radius:50%;width:29px;height:29px;padding:0;font-size:18px}
      #copy,#response{background:var(--accent);color:white;width:100%;font-weight:600;padding:11px}
      summary{list-style:none;font-weight:500}summary::-webkit-details-marker{display:none}
      summary:after{content:'›';margin-left:auto;color:var(--muted);font-size:18px}details[open]>summary:after{transform:rotate(90deg)}
      details{margin-top:5px}select{width:100%;margin:4px 0 8px}
      #add{width:100%;justify-content:flex-start}#saved{border-top:1px solid var(--line);padding-top:5px}
      small,output,.empty,.item{color:var(--muted);font-size:13px;overflow-wrap:anywhere}
      small,output:not(:empty),.empty,.item{display:block;padding:7px 10px}
      .item{display:flex}.row{margin-top:6px}output[data-error]{color:light-dark(#ae281e,#ffaaa0)}
      @media(prefers-reduced-motion:no-preference){section{animation:appear .15s ease-out}@keyframes appear{from{opacity:0;transform:translateY(3px)}}}
    </style>
    <button id="open" aria-expanded="false" aria-controls="popover" title="Copy to Anki · Drag or use arrow keys to move">
      <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="7" y="6" width="14" height="16" rx="3"/><path d="M4 17Q2 17 2 14V5Q2 2 5 2H14Q17 2 17 4M10 12H18M10 16H15"/></svg>Anki</button>
    <section id="popover" hidden aria-label="Copy to Anki">
      <header><b>Copy to Anki</b><button id="settings" aria-label="Settings" aria-expanded="false">···</button><button id="close" aria-label="Close">×</button></header>
      <div id="prefs" hidden><small>Version ${VERSION} · ${/Mac/.test(navigator.platform)?'⌘ ⇧ ⌥ C':'Ctrl + Shift + Alt + C'}</small><button id="reset">Reset position</button></div>
      <button id="copy">Copy selection</button>
      <details id="responses"><summary>Whole response</summary><select aria-label="Response to copy"></select><button id="response">Copy response</button></details>
      <button id="add">＋ Add selection</button>
      <details id="saved"><summary>Collection <span data-count>0</span></summary><div data-items></div>
      <div class="row"><button data-action="copy-combined">Copy all</button><button data-action="clear">Clear</button></div></details>
      <output aria-live="polite"></output>
    </section>`;
    document.documentElement.append(host);
    const q = s => root.querySelector(s);
    const open=q('#open'), panel=q('section'), picker=q('select'), status=q('output');
    let choices=[], chosen=null, busy=false, timer, drag, moved=false;
    const defaults=()=>({x:innerWidth-114,y:Math.max(14,innerHeight-174)});
    let pos=defaults();
    try {
      const saved=JSON.parse(localStorage.getItem('anki-button-v81'));
      if (Number.isFinite(saved?.x) && Number.isFinite(saved.y)) pos=saved;
    } catch {}
    function place(save=false) {
      const w=open.offsetWidth,h=open.offsetHeight;
      pos.x=Math.max(12,Math.min(pos.x,innerWidth-w-12));
      pos.y=Math.max(12,Math.min(pos.y,innerHeight-h-12));
      host.style.left=pos.x+'px';host.style.top=pos.y+'px';
      const above=pos.y>innerHeight-pos.y-h;
      panel.style.left=(Math.min(innerWidth-panel.offsetWidth-12,Math.max(12,pos.x+w-panel.offsetWidth))-pos.x)+'px';
      panel.style.top=above?'auto':h+9+'px';
      panel.style.bottom=above?h+9+'px':'auto';
      panel.style.maxHeight=Math.max(40,(above?pos.y:innerHeight-pos.y-h)-21)+'px';
      if(save)try{localStorage.setItem('anki-button-v81',JSON.stringify(pos));}catch{}
    }
    function refresh() {
      choices=responseRoots();
      const selected=choices.find(el=>lastSelectionRange && el.contains(lastSelectionRange.startContainer));
      if(!choices.includes(chosen)) chosen=selected || choices.at(-1);
      picker.replaceChildren(...choices.map((el,i)=>new Option((i+1)+'. '+(el.textContent.trim().replace(/\s+/g,' ').slice(0,75)||'Image'),String(i))));
      if(!choices.length) picker.add(new Option('No response available',''));
      picker.selectedIndex=Math.max(0,choices.indexOf(chosen));
      picker.disabled=q('#response').disabled=!choices.length;
    }
    function toggle(on) {
      panel.hidden=!on;open.setAttribute('aria-expanded',String(on));
      if(on){chosen=null;refresh();place();}
      else {q('#prefs').hidden=true;q('#settings').setAttribute('aria-expanded','false');}
    }
    const observer=new MutationObserver(()=>{
      if(panel.hidden || !q('#responses').open)return;
      clearTimeout(timer);timer=setTimeout(refresh,150);
    });
    observer.observe(document.body,{subtree:true,childList:true,characterData:true});
    picker.onchange=()=>{chosen=choices[picker.selectedIndex];};
    q('#responses').ontoggle=()=>{if(q('#responses').open)refresh();};
    root.addEventListener('pointerdown',e=>{rememberCurrentSelection();if(e.target.closest('button'))e.preventDefault();});
    document.addEventListener('pointerdown',e=>{if(!panel.hidden&&!e.composedPath().includes(host))toggle(false);},true);
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){toggle(false);open.focus();}},true);
    open.onclick=e=>{if(moved&&e.detail){moved=false;return;}toggle(panel.hidden);};
    open.onpointerdown=e=>{moved=false;drag={x:e.clientX-pos.x,y:e.clientY-pos.y};open.setPointerCapture(e.pointerId);};
    open.onpointermove=e=>{
      if(!drag)return;
      const x=e.clientX-drag.x,y=e.clientY-drag.y;
      if(!moved && Math.hypot(x-pos.x,y-pos.y)<4)return;
      moved=true;pos={x,y};place();
    };
    open.onlostpointercapture=()=>{drag=null;if(moved)place(true);};
    open.onkeydown=e=>{
      const d={ArrowLeft:[-10,0],ArrowRight:[10,0],ArrowUp:[0,-10],ArrowDown:[0,10]}[e.key];
      if(d){e.preventDefault();pos.x+=d[0];pos.y+=d[1];place(true);}
    };
    q('#close').onclick=()=>{toggle(false);open.focus();};
    q('#settings').onclick=e=>{const prefs=q('#prefs');prefs.hidden=!prefs.hidden;e.currentTarget.setAttribute('aria-expanded',String(!prefs.hidden));};
    q('#reset').onclick=()=>{pos=defaults();place(true);};
    window.addEventListener('resize',()=>place());
    let notice;
    async function run(task) {
      if(busy)return;
      busy=true;clearTimeout(notice);status.removeAttribute('data-error');status.textContent='Preparing…';
      try {
        const payload=await task();
        if(payload){
          await writeClipboard(payload);
          status.textContent=payload.stats?.withoutColors?'Copied without syntax colors':'Copied for Anki';
        } else status.textContent='Added to collection';
        if(panel.hidden)showToast(status.textContent);
        notice=setTimeout(()=>status.textContent='',3200);
      } catch(e) {
        status.setAttribute('data-error','');
        status.textContent=e.message || 'Copy failed. Try again.';
        if(panel.hidden)showToast(status.textContent,false);
      } finally {busy=false;}
    }
    q('#copy').onclick=()=>run(()=>prepareClipboardPayload(buildPayloadFromSelection()));
    q('#response').onclick=()=>run(()=>{
      const target=choices[picker.selectedIndex];
      const index=responseRoots().indexOf(target);
      if(!target || index<0 || !picker.value){refresh();throw Error('Choose a response again.');}
      return prepareClipboardPayload(buildPayloadFromResponse(index));
    });
    q('#add').onclick=()=>run(async()=>{
      const item=await prepareClipboardPayload(buildPayloadFromSelection());
      if(!item.html&&!item.text)throw Error('Select some content first.');
      collectorItems.push(item);renderCollectorPanel();
    });
    q('[data-action="copy-combined"]').onclick=()=>run(()=>({
      html:collectorItems.map(i=>'<div>'+i.html+'</div>').join('<div><br></div>'),
      text:collectorItems.map(i=>i.text).join('\n\n'),
      stats:{withoutColors:collectorItems.some(i=>i.stats.withoutColors)}
    }));
    q('[data-action="clear"]').onclick=()=>{collectorItems.length=0;renderCollectorPanel();};
    root.addEventListener('click',e=>{
      const b=e.target.closest('[data-remove-index]');
      if(b){collectorItems.splice(Number(b.dataset.removeIndex),1);renderCollectorPanel();}
    });
    renderCollectorPanel();place();
  }

  function matchesHotkey(event) {
    const mac = /Mac|iPhone|iPad|iPod/.test(
      navigator.platform || navigator.userAgent
    );

    if (mac) {
      return (
        event.code === CONFIG.hotkeyCode &&
        event.metaKey &&
        event.altKey &&
        event.shiftKey &&
        !event.ctrlKey
      );
    }

    return (
      event.code === CONFIG.hotkeyCode &&
      event.ctrlKey &&
      event.altKey &&
      event.shiftKey &&
      !event.metaKey
    );
  }

  document.addEventListener(
    'keydown',
    (event) => {
      if (!matchesHotkey(event)) return;

      event.preventDefault();
      event.stopImmediatePropagation();

      void copySelectionForAnki();
    },
    true
  );

  if (CONFIG.overrideNormalCopy) {
    document.addEventListener(
      'copy',
      (event) => {
        const selection = window.getSelection();

        if (
          !selection ||
          selection.rangeCount === 0 ||
          selection.isCollapsed
        ) {
          return;
        }

        event.preventDefault();
        event.stopImmediatePropagation();
        void copySelectionForAnki();
      },
      true
    );
  }

  window.AnkiCopy = {
    copy: copySelectionForAnki,
    buildPayloadFromSelection,
    buildPayloadFromResponse,
    responseRoots,
    transformHtml,
    prepareClipboardPayload,

    diagnostics() {
      return {
        version: VERSION,
        highlightAvailable: !!getHLJS(),
        collectorPanelMounted: !!document.querySelector('[data-anki-copy-ui]'),
        rememberedSelection: !!lastSelectionRange,
        shortcut: 'Command + Option + Shift + C'
      };
    },

    hasRememberedSelection() {
      return !!lastSelectionRange;
    },

    clearRememberedSelection() {
      lastSelectionRange = null;
      return true;
    },

    config: CONFIG
  };

  mountCollectorPanel();

  console.info(
    `[Copy for Anki] v${VERSION} loaded · Highlight.js: ${getHLJS() ? 'ready' : 'NOT AVAILABLE'} · Shortcut: Command + Option + Shift + C`
  );
})();
