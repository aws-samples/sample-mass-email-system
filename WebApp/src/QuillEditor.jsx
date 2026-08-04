import { useEffect, useRef } from 'react';
import Quill from 'quill';
import { sanitizeHtml } from './sanitize';
import 'quill/dist/quill.snow.css';

const fontStyles = `
.ql-font-arial { font-family: Arial, sans-serif; }
.ql-font-comic-sans { font-family: 'Comic Sans MS', cursive; }
.ql-font-courier-new { font-family: 'Courier New', monospace; }
.ql-font-georgia { font-family: Georgia, serif; }
.ql-font-helvetica { font-family: Helvetica, sans-serif; }
.ql-font-times-new-roman { font-family: 'Times New Roman', serif; }
.ql-font-verdana { font-family: Verdana, sans-serif; }
.ql-font-calibri { font-family: Calibri, sans-serif; }
.ql-font-cambria { font-family: Cambria, serif; }
.ql-font-tahoma { font-family: Tahoma, sans-serif; }

.ql-picker.ql-font .ql-picker-label[data-value="arial"]::before,
.ql-picker.ql-font .ql-picker-item[data-value="arial"]::before { content: 'Arial'; font-family: Arial, sans-serif; }
.ql-picker.ql-font .ql-picker-label[data-value="comic-sans"]::before,
.ql-picker.ql-font .ql-picker-item[data-value="comic-sans"]::before { content: 'Comic Sans MS'; font-family: 'Comic Sans MS', cursive; }
.ql-picker.ql-font .ql-picker-label[data-value="courier-new"]::before,
.ql-picker.ql-font .ql-picker-item[data-value="courier-new"]::before { content: 'Courier New'; font-family: 'Courier New', monospace; }
.ql-picker.ql-font .ql-picker-label[data-value="georgia"]::before,
.ql-picker.ql-font .ql-picker-item[data-value="georgia"]::before { content: 'Georgia'; font-family: Georgia, serif; }
.ql-picker.ql-font .ql-picker-label[data-value="helvetica"]::before,
.ql-picker.ql-font .ql-picker-item[data-value="helvetica"]::before { content: 'Helvetica'; font-family: Helvetica, sans-serif; }
.ql-picker.ql-font .ql-picker-label[data-value="times-new-roman"]::before,
.ql-picker.ql-font .ql-picker-item[data-value="times-new-roman"]::before { content: 'Times New Roman'; font-family: 'Times New Roman', serif; }
.ql-picker.ql-font .ql-picker-label[data-value="verdana"]::before,
.ql-picker.ql-font .ql-picker-item[data-value="verdana"]::before { content: 'Verdana'; font-family: Verdana, sans-serif; }
.ql-picker.ql-font .ql-picker-label[data-value="calibri"]::before,
.ql-picker.ql-font .ql-picker-item[data-value="calibri"]::before { content: 'Calibri'; font-family: Calibri, sans-serif; }
.ql-picker.ql-font .ql-picker-label[data-value="cambria"]::before,
.ql-picker.ql-font .ql-picker-item[data-value="cambria"]::before { content: 'Cambria'; font-family: Cambria, serif; }
.ql-picker.ql-font .ql-picker-label[data-value="tahoma"]::before,
.ql-picker.ql-font .ql-picker-item[data-value="tahoma"]::before { content: 'Tahoma'; font-family: Tahoma, sans-serif; }

.ql-editor {
  background-color: white !important;
  min-height: 240px !important;
  color: #000000 !important;
}
.ql-container {
  background-color: white !important;
  border: 1px solid #d5dbdb !important;
  border-radius: 0 0 4px 4px !important;
  min-width: 970px !important;
}
.ql-toolbar {
  background-color: white !important;
  color: #000000 !important;
  border: 1px solid #d5dbdb !important;
  border-bottom: none !important;
  border-radius: 4px 4px 0 0 !important;
  width: 100% !important;
  min-width: 970px !important;
  flex-wrap: nowrap !important;
  overflow-x: auto !important;
}
.ql-toolbar .ql-picker-label,
.ql-toolbar .ql-picker-item,
.ql-toolbar button {
  color: #000000 !important;
  opacity: 1 !important;
}
.ql-toolbar .ql-stroke {
  stroke: #000000 !important;
}
.ql-toolbar .ql-fill {
  fill: #000000 !important;
}
/* Ensure color picker dropdowns are visible above dark backgrounds */
.ql-toolbar .ql-picker-options {
  background-color: white !important;
  border: 1px solid #d5dbdb !important;
  z-index: 10000 !important;
}
.ql-toolbar .ql-color-picker .ql-picker-options,
.ql-toolbar .ql-background .ql-picker-options {
  width: 198px !important;
}
.ql-tooltip {
  background-color: white !important;
  color: #000000 !important;
  border: 1px solid #d5dbdb !important;
  z-index: 10000 !important;
}
.ql-tooltip input[type="text"] {
  color: #000000 !important;
  background-color: white !important;
}
`;

// Register fonts once at module level (not inside effects)
const Font = Quill.import('formats/font');
Font.whitelist = ['arial', 'comic-sans', 'courier-new', 'georgia', 'helvetica', 'times-new-roman', 'verdana', 'calibri', 'cambria', 'tahoma'];
Quill.register(Font, true);

// Inject styles once at module level
if (typeof document !== 'undefined' && !document.getElementById('quill-editor-styles')) {
  const style = document.createElement('style');
  style.id = 'quill-editor-styles';
  style.textContent = fontStyles;
  document.head.appendChild(style);
}

function QuillEditor({ value, onChange, placeholder }) {
  const wrapperRef = useRef(null);
  const quillRef = useRef(null);
  const isInternalChange = useRef(false);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;

    // Create a fresh div for Quill to attach to.
    // This ensures cleanup is just "empty the wrapper" — no stale toolbar siblings.
    const editorDiv = document.createElement('div');
    wrapper.appendChild(editorDiv);

    const quill = new Quill(editorDiv, {
      theme: 'snow',
      placeholder: placeholder || 'Enter text here...',
      modules: {
        toolbar: [
          [{ 'font': Font.whitelist }, { 'size': ['small', false, 'large', 'huge'] }],
          ['bold', 'italic', 'underline', 'strike'],
          [{ 'color': [] }, { 'background': [] }],
          [{ 'script': 'sub' }, { 'script': 'super' }],
          [{ 'header': 1 }, { 'header': 2 }, 'blockquote', 'code-block'],
          [{ 'list': 'ordered' }, { 'list': 'bullet' }, { 'indent': '-1' }, { 'indent': '+1' }],
          [{ 'direction': 'rtl' }, { 'align': [] }],
          ['link', 'image'],
          ['clean']
        ]
      }
    });

    quillRef.current = quill;

    quill.on('text-change', (delta, oldDelta, source) => {
      if (source === 'user') {
        isInternalChange.current = true;
        if (onChangeRef.current) {
          onChangeRef.current(quill.root.innerHTML);
        }
        setTimeout(() => { isInternalChange.current = false; }, 0);
      }
    });

    // Set initial value
    if (value) {
      // Content is DOMPurify-sanitized by sanitizeHtml() before assignment.
      // nosemgrep: javascript.browser.security.insecure-innerhtml, javascript.browser.security.insecure-document-method
      quill.root.innerHTML = sanitizeHtml(value);
    }

    return () => {
      quillRef.current = null;
      // Nuke everything Quill created (toolbar + container) in one shot
      wrapper.innerHTML = '';
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync external value changes (not our own edits)
  useEffect(() => {
    if (quillRef.current && !isInternalChange.current) {
      const currentHtml = quillRef.current.root.innerHTML;
      if (value !== currentHtml) {
        // Content is DOMPurify-sanitized by sanitizeHtml() before assignment.
        // nosemgrep: javascript.browser.security.insecure-innerhtml, javascript.browser.security.insecure-document-method
        quillRef.current.root.innerHTML = sanitizeHtml(value || '');
      }
    }
  }, [value]);

  return (
    <div
      ref={wrapperRef}
      style={{
        width: '100%'
      }}
    />
  );
}

export default QuillEditor;
