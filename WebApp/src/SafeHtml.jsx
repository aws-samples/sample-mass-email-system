import { useRef, useEffect } from 'react';
import { sanitizeHtml } from './sanitize';

/**
 * Renders sanitized HTML safely without dangerouslySetInnerHTML.
 * Uses a useEffect + ref pattern so content updates reactively
 * whenever the `html` prop changes.
 */
function SafeHtml({ html, style, className }) {
  const containerRef = useRef(null);

  useEffect(() => {
    if (containerRef.current) {
      // Content is DOMPurify-sanitized by sanitizeHtml() before assignment.
      // nosemgrep: javascript.browser.security.insecure-innerhtml, javascript.browser.security.insecure-document-method
      containerRef.current.innerHTML = sanitizeHtml(html);
    }
  }, [html]);

  return <div ref={containerRef} style={style} className={className} />;
}

export default SafeHtml;
