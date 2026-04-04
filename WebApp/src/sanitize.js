import DOMPurify from 'dompurify';

/**
 * Shared DOMPurify configuration for email HTML preview.
 *
 * Uses DOMPurify's defaults (which already strip <script>, <iframe>,
 * event handlers like onclick/onerror, and javascript: URIs) with
 * targeted hardening on top. This preserves the full range of HTML/CSS
 * that email templates rely on for rendering.
 */
const SANITIZE_CONFIG = {
  ALLOW_DATA_ATTR: false,
  FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'input', 'textarea', 'select', 'button', 'base', 'meta'],
  FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'onfocus', 'onblur', 'onsubmit', 'onchange', 'onkeydown', 'onkeyup', 'onkeypress'],
};

/**
 * Sanitize HTML content using the shared config.
 * Safe for rendering email template previews — preserves layout,
 * styles, images, tables, and formatting while blocking scripts
 * and other dangerous elements.
 *
 * @param {string} html - Raw HTML string to sanitize
 * @returns {string} Sanitized HTML string
 */
export function sanitizeHtml(html) {
  return DOMPurify.sanitize(html || '', SANITIZE_CONFIG);
}
