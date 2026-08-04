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

/**
 * True when the HTML carries document-level structure that fragment-mode
 * sanitizing would discard (<html>, <head>, <style>, @media rules).
 */
function looksLikeDocument(html) {
  return /<!doctype|<html|<head|<body|<style/i.test(html);
}

/**
 * Sanitize HTML that is about to be persisted as an SES template.
 *
 * Same rules as sanitizeHtml, but preserves document structure when the
 * input has it. Fragment mode (DOMPurify's default) drops <html>, <head>,
 * <style> and every @media rule, which would silently strip the CSS from
 * uploaded email templates. WHOLE_DOCUMENT keeps that markup while still
 * removing scripts, event handlers, javascript: URIs, iframes and forms.
 *
 * Plain fragments (for example rich text editor output) are passed through
 * fragment mode so they come back unwrapped and unchanged.
 *
 * @param {string} html - Raw HTML string to sanitize before sending
 * @returns {string} Sanitized HTML string
 */
export function sanitizeEmailHtml(html) {
  const input = html || '';
  return DOMPurify.sanitize(input, {
    ...SANITIZE_CONFIG,
    WHOLE_DOCUMENT: looksLikeDocument(input),
  });
}
