/* Copyright (c) 2026 bbchaos. BBLife 免费使用许可 applies; see LICENSE-BBLIFE.txt.
 * Adapted from BBLife static/core/blackboard-editor.js for BBTrading public edition:
 * module API, injected safe renderer, raw Markdown storage, React lifecycle cleanup and attachment bridge.
 */
  const blockStart = line => /^(?: {0,3}(?:#{1,6}\s|[-+*]\s|\d+\.\s|>\s?|`{3,}|~{3,}|-{3,}\s*$))/.test(line);

  export function splitBlocks(source) {
    const lines = source.replace(/\r\n?/g, '\n').split('\n');
    const blocks = [];
    for (let i = 0; i < lines.length;) {
      const start = i++;
      const line = lines[start];
      const fence = line.match(/^ {0,3}(`{3,}|~{3,})/);
      const list = /^ {0,3}(?:[-+*]|\d+\.)\s/.test(line);
      const quote = /^ {0,3}>/.test(line);
      if (fence) {
        while (i < lines.length) {
          const close = lines[i++].trim();
          if (close.length >= fence[1].length && [...close].every(char => char === fence[1][0])) break;
        }
      } else if (line.trim() && !/^ {0,3}(?:#{1,6}\s|-{3,}\s*$)/.test(line)) {
        while (i < lines.length && lines[i].trim()) {
          const next = lines[i];
          if (list ? !/^ {0,3}(?:[-+*]|\d+\.)\s/.test(next) : quote ? !/^ {0,3}>/.test(next) : blockStart(next)) break;
          i++;
        }
      }
      blocks.push({source: lines.slice(start, i).join('\n')});
    }
    return blocks;
  }

  function sourceSelection(model, range) {
    const source = model.source;
    const hidden = [];
    const fence = source.match(/^ {0,3}(`{3,}|~{3,})[^\n]*(?:\n|$)/);
    if (fence) {
      hidden.push([0, fence[0].length]);
      const lastLine = source.lastIndexOf('\n') + 1;
      const closing = source.slice(lastLine).trim();
      if (closing.length >= fence[1].length && [...closing].every(char => char === fence[1][0])) hidden.push([lastLine, source.length]);
    } else {
      for (const match of source.matchAll(/^ {0,3}(?:#{1,6}[ \t]+|[-+*][ \t]+|\d+\.[ \t]+|>[ \t]?)/gm)) hidden.push([match.index, match.index + match[0].length]);
      for (const match of source.matchAll(/\]\(https?:\/\/[^\s)]+\)|==\{(?:yellow|red|green|blue|pink)\}/g)) hidden.push([match.index, match.index + match[0].length]);
    }
    const walker = document.createTreeWalker(model.host, NodeFilter.SHOW_TEXT);
    const segments = [];
    let cursor = 0, visible = 0;
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const text = node.textContent;
      if (!text.length) continue;
      let matched = text;
      let index = -1;
      while (matched.length) {
        index = source.indexOf(matched, cursor);
        while (index >= 0 && !(node.parentElement.closest('code') && !fence) && hidden.some(([start, end]) => index < end && index + matched.length > start)) index = source.indexOf(matched, index + 1);
        if (index >= 0 || !matched.endsWith('\n')) break;
        matched = matched.slice(0, -1);
      }
      if (index < 0) return null;
      segments.push({visible, length: text.length, source: index, matched: matched.length});
      visible += text.length; cursor = index + matched.length;
    }
    if (!segments.length) return model.host.querySelector('hr') ? [0, source.length] : null;
    const offset = (node, position) => {
      const before = document.createRange();
      before.selectNodeContents(model.host); before.setEnd(node, position);
      return before.toString().length;
    };
    const mapOffset = (position, ending) => {
      const segment = segments.find(item => ending ? position <= item.visible + item.length : position < item.visible + item.length) || segments.at(-1);
      return segment.source + Math.max(0, Math.min(segment.matched, position - segment.visible));
    };
    return [mapOffset(offset(range.startContainer, range.startOffset), false), mapOffset(offset(range.endContainer, range.endOffset), true)];
  }

  function caretRect(highlight, position) {
    const walker = document.createTreeWalker(highlight, NodeFilter.SHOW_TEXT);
    let remaining = position;
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (remaining > node.length) { remaining -= node.length; continue; }
      const range = document.createRange();
      range.setStart(node, remaining); range.collapse(true);
      const marker = document.createElement('span'); marker.textContent = '\u200b';
      range.insertNode(marker);
      const rect = marker.getBoundingClientRect();
      marker.remove(); highlight.normalize();
      return rect;
    }
  }

  export function createBlackboardEditor(editor, initial, renderSource, label) {
    const lifetime = new AbortController();
    const listen = (target, type, handler, options = {}) => target.addEventListener(type, handler,
      typeof options === 'boolean' ? {capture: options, signal: lifetime.signal} : {...options, signal: lifetime.signal});
    let models = [];
    let active = null;
    let pointerStart = null;
    let pointerDragged = false;
    let history = [], historyIndex = -1, restoring = false, lastEdit = null;
    listen(editor, 'pointerdown', event => {
      pointerStart = {x: event.clientX, y: event.clientY, input: event.target === active?.input ? active.input : null};
      pointerDragged = false;
      lastEdit = null;
    }, true);
    const trackSelection = event => {
      if (pointerStart && Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > 4) pointerDragged = true;
    };
    listen(editor, 'pointermove', trackSelection, true);
    listen(document, 'pointerup', event => {
      if (!pointerStart) return;
      const origin = pointerStart.input;
      trackSelection(event); pointerStart = null;
      // Transfer only after native selection and click have settled, including outside releases.
      if (pointerDragged) requestAnimationFrame(() => { if (!transferInputDrag(origin, event)) transferSelection(); });
    }, true);
    listen(document, 'pointercancel', () => { pointerStart = null; pointerDragged = false; }, true);
    const selecting = event => event.detail > 0 && pointerDragged;
    editor.contentEditable = 'false';
    editor.setAttribute('role', 'group');
    editor.setAttribute('aria-label', label);
    editor.classList.add('blackboard-markdown');
    const value = () => {
      const source = models.map(model => model === active?.model ? active.input.value : model.source).join('\n');
      return source;
    };
    const notify = () => editor.dispatchEvent(new Event('input', {bubbles: true}));
    const mirror = () => {
      const {input, highlight, model, host} = active;
      model.source = input.value;
      const heading = input.value.match(/^(#{1,6})\s/);
      host.dataset.heading = heading && !input.value.includes('\n') ? heading[1].length : '';
      host.style.removeProperty('min-height');
      highlight.replaceChildren();
      const markers = /(^#{1,6}[ \t]+|^[-+>][ \t]+|^\d+\.[ \t]+|\*\*|__|~~|`+|\*|_)/gm;
      let start = 0;
      for (const match of input.value.matchAll(markers)) {
        highlight.append(document.createTextNode(input.value.slice(start, match.index)));
        const span = document.createElement('span'); span.className = 'md-source-marker'; span.textContent = match[0];
        highlight.append(span); start = match.index + match[0].length;
      }
      highlight.append(document.createTextNode(input.value.slice(start) + '\n'));
    };
    const show = model => {
      model.host.replaceChildren();
      model.host.classList.remove('is-editing');
      model.host.style.removeProperty('min-height');
      delete model.host.dataset.heading;
      model.host.tabIndex = 0;
      model.host.setAttribute('role', 'button');
      model.host.setAttribute('aria-label', model.source.trim() ? '编辑段落：' + model.source.replace(/\s+/g, ' ').slice(0, 60) : '编辑空白段落');
      renderSource(model.host, model.source);
      if (!model.source.trim()) model.host.classList.add('is-empty');
      else model.host.classList.remove('is-empty');
    };
    const finish = () => {
      if (!active) return;
      const previous = active;
      previous.model.source = previous.input.value;
      active = null;
      const parts = splitBlocks(previous.model.source);
      if (parts.length > 1) {
        const index = models.indexOf(previous.model);
        models.splice(index, 1, ...parts);
        previous.host.replaceWith(...parts.map(add));
        return parts.at(-1);
      }
      show(previous.model);
      return previous.model;
    };
    const activate = (model, offset = model.source.length, endOffset = offset, direction = 'none') => {
      if (active?.model === model) return;
      finish();
      const host = model.host;
      host.replaceChildren(); host.classList.add('is-editing');
      host.removeAttribute('role'); host.removeAttribute('tabindex');
      const wrap = document.createElement('div'); wrap.className = 'md-source-wrap';
      const highlight = document.createElement('div'); highlight.className = 'md-source-mirror'; highlight.setAttribute('aria-hidden', 'true');
      const input = document.createElement('textarea'); input.className = 'md-source-area'; input.rows = 1;
      input.setAttribute('aria-label', '编辑当前段落 Markdown'); input.spellcheck = false; input.value = model.source;
      wrap.append(highlight, input); host.append(wrap);
      active = {model, host, input, highlight};
      mirror(); input.focus(); input.setSelectionRange(offset, endOffset, direction);
      input.addEventListener('input', mirror);
      input.addEventListener('pointerdown', () => { if (active?.input === input) delete active.verticalColumn; });
      input.addEventListener('compositionend', () => { mirror(); notify(); });
      input.addEventListener('blur', () => { if (active?.input === input) finish(); });
      input.addEventListener('keydown', event => {
        if (event.isComposing || event.keyCode === 229) return;
        if (event.key === 'Escape') {
          event.preventDefault(); const rendered = finish(); rendered?.host.focus(); return;
        }
        const currentIndex = models.indexOf(model);
        const startPosition = input.selectionStart, endPosition = input.selectionEnd;
        const vertical = event.key === 'ArrowUp' || event.key === 'ArrowDown';
        if (!vertical) delete active.verticalColumn;
        if (vertical && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey && startPosition === endPosition) {
          const down = event.key === 'ArrowDown';
          const current = caretRect(highlight, startPosition);
          const edge = caretRect(highlight, down ? input.value.length : 0);
          const next = models[currentIndex + (down ? 1 : -1)];
          if (next && Math.abs(current.top - edge.top) < 1) {
            event.preventDefault();
            const column = active.verticalColumn ?? current.left - input.getBoundingClientRect().left;
            activate(next, down ? 0 : next.source.length);
            const target = active;
            const boundary = down ? 0 : target.input.value.length;
            const first = caretRect(target.highlight, boundary);
            let closest = boundary, distance = Infinity;
            for (let position = boundary; position >= 0 && position <= target.input.value.length; position += down ? 1 : -1) {
              const rect = caretRect(target.highlight, position);
              if (Math.abs(rect.top - first.top) >= 1) break;
              const offset = Math.abs(rect.left - target.input.getBoundingClientRect().left - column);
              if (offset < distance) { closest = position; distance = offset; }
            }
            target.input.setSelectionRange(closest, closest);
            target.verticalColumn = column;
            return;
          }
        }
        if (event.key === 'Backspace' && startPosition === 0 && endPosition === 0 && currentIndex > 0) {
          event.preventDefault();
          const previous = models[currentIndex - 1], boundary = previous.source.length;
          previous.source += input.value;
          active = null; models.splice(currentIndex, 1); host.remove(); show(previous);
          activate(previous, boundary); notify(); return;
        }
        if (event.key === 'Delete' && startPosition === input.value.length && endPosition === startPosition && currentIndex < models.length - 1) {
          event.preventDefault(); const next = models[currentIndex + 1];
          input.value += next.source; input.setSelectionRange(startPosition, startPosition);
          models.splice(currentIndex + 1, 1); next.host.remove(); mirror(); notify(); return;
        }
        if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'b') {
          event.preventDefault();
          const start = input.selectionStart, end = input.selectionEnd;
          const selected = input.value.slice(start, end);
          if (selected.startsWith('**') && selected.endsWith('**') && selected.length > 4) {
            input.setRangeText(selected.slice(2, -2), start, end, 'select');
          } else if (input.value.slice(Math.max(0, start - 2), start) === '**' && input.value.slice(end, end + 2) === '**') {
            input.value = input.value.slice(0, start - 2) + selected + input.value.slice(end + 2);
            input.setSelectionRange(start - 2, end - 2);
          } else {
            input.setRangeText('**' + selected + '**', start, end, 'select');
            input.setSelectionRange(start + 2, end + 2);
          }
          mirror(); notify(); return;
        }
        if (event.key !== 'Enter' || event.shiftKey) return;
        const source = input.value;
        const start = input.selectionStart, end = input.selectionEnd;
        const code = source.match(/^ {0,3}(`{3,}|~{3,})/);
        if (code) {
          const last = source.slice(0, start).split('\n').at(-1).trim();
          if (!(start === source.length && source.includes('\n') && last.length >= code[1].length && [...last].every(char => char === code[1][0]))) return;
          event.preventDefault(); insertAfter(model, ''); return;
        }
        const lineStart = source.lastIndexOf('\n', start - 1) + 1;
        const line = source.slice(lineStart, start);
        const list = line.match(/^( {0,3})([-+*]|\d+\.)[ \t]+(.*)$/);
        if (list && start === end) {
          event.preventDefault();
          if (!list[3].trim() && !/^\d+\.$/.test(list[2])) {
            input.value = source.slice(0, lineStart).replace(/\n$/, '') + source.slice(end);
            model.source = input.value; insertAfter(model, '');
          } else {
            const marker = /\d/.test(list[2]) ? Number.parseInt(list[2], 10) + 1 + '.' : list[2];
            input.setRangeText('\n' + list[1] + marker + ' ', start, end, 'end'); mirror(); notify();
          }
          return;
        }
        event.preventDefault();
        input.value = source.slice(0, start); model.source = input.value;
        insertAfter(model, source.slice(end));
      });
    };
    const add = model => {
      const host = document.createElement('div'); host.className = 'md-block'; model.host = host;
      host.addEventListener('click', event => {
        if (active?.model === model || selecting(event)) return;
        let offset = model.source.length;
        const caret = document.caretRangeFromPoint?.(event.clientX, event.clientY);
        if (caret?.startContainer.nodeType === Node.TEXT_NODE && host.contains(caret.startContainer)) {
          const index = model.source.indexOf(caret.startContainer.textContent);
          if (index >= 0) offset = index + caret.startOffset;
        }
        activate(model, offset);
      });
      host.addEventListener('keydown', event => {
        if (event.target !== host) return;
        if (active?.model !== model && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); activate(model); }
      });
      show(model); return host;
    };
    const insertAfter = (model, source) => {
      const anchor = finish() || model;
      const next = {source};
      models.splice(models.indexOf(anchor) + 1, 0, next);
      anchor.host.after(add(next)); activate(next, 0); notify();
    };
    function transferInputDrag(input, event) {
      if (!input || active?.input !== input) return false;
      const caret = document.caretRangeFromPoint?.(event.clientX, event.clientY);
      if (!caret || !editor.contains(caret.startContainer)) return false;
      const target = models.find(model => model.host.contains(caret.startContainer));
      if (!target || target === active.model) return false;
      const mapped = target.source.trim() ? sourceSelection(target, caret) : [0, 0];
      if (!mapped) return false;
      const originIndex = models.indexOf(active.model), targetIndex = models.indexOf(target);
      const backward = targetIndex < originIndex;
      const anchor = input.selectionDirection === 'backward' ? input.selectionEnd : input.selectionStart;
      const selected = models.slice(Math.min(originIndex, targetIndex), Math.max(originIndex, targetIndex) + 1);
      const offset = model => selected.slice(0, selected.indexOf(model)).reduce((sum, item) => sum + item.source.length + 1, 0);
      const start = backward ? mapped[0] : offset(active.model) + anchor;
      const end = backward ? offset(active.model) + anchor : offset(target) + mapped[1];
      const height = selected.at(-1).host.getBoundingClientRect().bottom - selected[0].host.getBoundingClientRect().top;
      active = null;
      const first = selected[0];
      first.source = selected.map(model => model.source).join('\n');
      models.splice(models.indexOf(first), selected.length, first);
      selected.slice(1).forEach(model => model.host.remove());
      activate(first, start, end, backward ? 'backward' : 'forward');
      first.host.style.minHeight = height + 'px';
      return true;
    }
    function transferSelection() {
      if (active?.input === document.activeElement || !editor.isConnected) return;
      const selection = window.getSelection();
      if (!selection?.rangeCount || selection.isCollapsed) return;
      const range = selection.getRangeAt(0);
      if (!editor.contains(range.startContainer) || !editor.contains(range.endContainer)) return;
      const selected = models.filter(item => range.intersectsNode(item.host));
      if (!selected.length || selected.some(item => item === active?.model)) return;
      const first = selected[0], last = selected.at(-1);
      const endpoint = (model, atEnd) => {
        const clipped = range.cloneRange();
        clipped.selectNodeContents(model.host);
        if (model.host.contains(range.startContainer)) clipped.setStart(range.startContainer, range.startOffset);
        if (model.host.contains(range.endContainer)) clipped.setEnd(range.endContainer, range.endOffset);
        if (!model.source.trim()) return 0;
        const mapped = sourceSelection(model, clipped);
        return mapped ? mapped[atEnd ? 1 : 0] : null;
      };
      const start = endpoint(first, false), end = endpoint(last, true);
      if (start === null || end === null) return;
      const endOffset = selected.slice(0, -1).reduce((total, item) => total + item.source.length + 1, 0) + end;
      if (start === endOffset) return;
      const direction = selection.anchorNode === range.startContainer && selection.anchorOffset === range.startOffset ? 'forward' : 'backward';
      const height = last.host.getBoundingClientRect().bottom - first.host.getBoundingClientRect().top;
      finish();
      // Joining preserves the serialized source; leaving the editor splits blocks again.
      first.source = selected.map(item => item.source).join('\n');
      models.splice(models.indexOf(first), selected.length, first);
      selected.slice(1).forEach(item => item.host.remove());
      activate(first, start, endOffset, direction);
      // Preserve the selected region's footprint until the next edit or blur.
      first.host.style.minHeight = height + 'px';
    }
    const snapshot = () => ({
      source: models.map(model => model === active?.model ? active.input.value : model.source).join('\n'),
      offset: active ? models.slice(0, models.indexOf(active.model)).reduce((total, model) => total + model.source.length + 1, 0) + active.input.selectionStart : 0,
    });
    const load = (stored, resetHistory = true) => {
      active = null;
      const source = stored;
      models = splitBlocks(source);
      editor.replaceChildren(...models.map(add));
      if (resetHistory) { history = [snapshot()]; historyIndex = 0; lastEdit = null; }
    };
    listen(editor, 'beforeinput', () => {
      if (!restoring && history[historyIndex]?.source === snapshot().source) history[historyIndex] = snapshot();
    });
    listen(editor, 'input', event => {
      if (restoring || event.isComposing) return;
      const state = snapshot();
      if (history[historyIndex]?.source === state.source) return;
      const type = event.inputType;
      const now = Date.now();
      const grouped = type && /^(insertText|deleteContentBackward|deleteContentForward)$/.test(type)
        && lastEdit?.type === type && now - lastEdit.time < 750 && historyIndex === history.length - 1;
      if (grouped) history[historyIndex] = state;
      else {
        history.splice(historyIndex + 1);
        history.push(state);
        if (history.length > 100) history.shift();
        historyIndex = history.length - 1;
      }
      lastEdit = {type, time: now};
    });
    listen(editor, 'keydown', event => {
      if (event.isComposing || event.keyCode === 229) return;
      const command = (event.ctrlKey || event.metaKey) && !event.altKey;
      const undo = command && event.key.toLowerCase() === 'z' && !event.shiftKey;
      const redo = command && (event.key.toLowerCase() === 'y' || (event.key.toLowerCase() === 'z' && event.shiftKey));
      if (undo || redo) {
        event.preventDefault(); event.stopPropagation();
        const next = historyIndex + (undo ? -1 : 1);
        if (next < 0 || next >= history.length) return;
        restoring = true;
        try {
          historyIndex = next;
          const state = history[next];
          load(state.source, false);
          let offset = state.offset;
          for (const model of models) {
            if (offset <= model.source.length || model === models.at(-1)) { activate(model, Math.min(offset, model.source.length)); break; }
            offset -= model.source.length + 1;
          }
          notify();
        } finally { restoring = false; lastEdit = null; }
        return;
      }
      if (history[historyIndex]?.source === snapshot().source) history[historyIndex] = snapshot();
      if (command || !['Backspace', 'Delete'].includes(event.key) && event.key.length !== 1) lastEdit = null;
    }, true);
    // Clicking empty space at the bottom creates an editable paragraph.
    listen(editor, 'click', event => {
      if (event.target !== editor || selecting(event)) return;
      const last = models.at(-1);
      if (event.clientY < last.host.getBoundingClientRect().bottom) return;
      if (last.source.trim()) insertAfter(last, '');
      else activate(last);
    });
    load(initial);
    return {
      serialize: value, load,
      selection: () => {
        const offset = active ? models.slice(0, models.indexOf(active.model)).reduce((total, model) => total + model.source.length + 1, 0) : 0;
        return {value: value(), start: offset + (active?.input.selectionStart ?? 0), end: offset + (active?.input.selectionEnd ?? 0)};
      },
      replaceSource: (source, offset = source.length) => {
        load(source, false); notify();
        for (const model of models) {
          if (offset <= model.source.length || model === models.at(-1)) { activate(model, Math.min(offset, model.source.length)); break; }
          offset -= model.source.length + 1;
        }
      },
      refresh: () => { for (const model of models) if (model !== active?.model) show(model); },
      destroy: () => { lifetime.abort(); editor.replaceChildren(); active = null; models = []; },
    };
  }
