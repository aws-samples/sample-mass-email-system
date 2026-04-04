import { useEffect, useRef } from 'react';
import Quill from 'quill';
import { sanitizeHtml } from './sanitize';
import 'quill/dist/quill.snow.css';

// Font styles to match ManageTemplates.js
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
  min-height: 150px !important;
  color: #000000 !important;
}
.ql-container {
  background-color: white !important;
}
.ql-toolbar {
  background-color: white !important;
  color: #000000 !important;
  border: 1px solid #d5dbdb !important;
  border-bottom: none !important;
  border-radius: 4px 4px 0 0 !important;
  width: 100% !important;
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
`;

function QuillEditor({ value, onChange, placeholder }) {
  const editorRef = useRef(null);
  const quillRef = useRef(null);

  useEffect(() => {
    if (editorRef.current && !quillRef.current) {
      // Inject styles once
      if (!document.getElementById('quill-editor-styles')) {
        const style = document.createElement('style');
        style.id = 'quill-editor-styles';
        style.textContent = fontStyles;
        document.head.appendChild(style);
      }
      
      // Register custom fonts
      const Font = Quill.import('formats/font');
      Font.whitelist = ['arial', 'comic-sans', 'courier-new', 'georgia', 'helvetica', 'times-new-roman', 'verdana', 'calibri', 'cambria', 'tahoma'];
      Quill.register(Font, true);
      
      quillRef.current = new Quill(editorRef.current, {
        theme: 'snow',
        placeholder: placeholder || 'Enter text here...',
        modules: {
          toolbar: [
            [{ 'font': ['arial', 'comic-sans', 'courier-new', 'georgia', 'helvetica', 'times-new-roman', 'verdana', 'calibri', 'cambria', 'tahoma'] }, { 'size': ['small', false, 'large', 'huge'] }],
            ['bold', 'italic', 'underline', 'strike'],
            [{ 'color': [] }, { 'background': [] }],
            [{ 'script': 'sub'}, { 'script': 'super' }],
            [{ 'header': 1 }, { 'header': 2 }, 'blockquote', 'code-block'],
            [{ 'list': 'ordered'}, { 'list': 'bullet' }, { 'indent': '-1'}, { 'indent': '+1' }],
            [{ 'direction': 'rtl' }, { 'align': [] }],
            ['link', 'image', 'video', 'formula'],
            ['clean']
          ]
        }
      });

      quillRef.current.on('text-change', () => {
        const html = quillRef.current.root.innerHTML;
        if (onChange) {
          onChange(html);
        }
      });
    }
  }, [placeholder, onChange]);

  useEffect(() => {
    if (quillRef.current && value !== quillRef.current.root.innerHTML) {
      try {
        // Try to parse as Delta format first (safest)
        if (typeof value === 'object' && value.ops) {
          quillRef.current.setContents(value);
        } else if (typeof value === 'string') {
          // For HTML strings, convert to Delta using Quill's converter
          const sanitizedValue = sanitizeHtml(value || '');
          const tempDiv = document.createElement('div');
          tempDiv.innerHTML = sanitizedValue;
          const delta = quillRef.current.clipboard.convert(tempDiv);
          quillRef.current.setContents(delta);
        }
      } catch (error) {
        // Fallback: set as plain text
        quillRef.current.setText(value || '');
      }
    }
  }, [value]);

  return (
    <div 
      ref={editorRef} 
      style={{ 
        minHeight: '300px',
        backgroundColor: 'white',
        border: '1px solid #d5dbdb',
        borderRadius: '0 0 4px 4px',
        width: '100%'
      }}
    />
  );
}

export default QuillEditor;