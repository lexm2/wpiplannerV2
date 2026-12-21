// pdf.js parses off the main thread. Wrapped so Vite bundles it like the app's
// other workers; pdf.js's own file is an .mjs, which nginx sends as plain data.
import 'pdfjs-dist/legacy/build/pdf.worker.min.mjs';
