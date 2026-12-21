import DOMPurify from 'dompurify-jsdom';
import { JSDOM } from 'jsdom';

// DOMPurify does not support happy-dom for sanitization. Tests keep using
// happy-dom for Svelte components, while DOMPurify runs against jsdom.
const { window } = new JSDOM('<!doctype html><html><body></body></html>', {
  url: 'http://localhost',
});

export default DOMPurify(window);
