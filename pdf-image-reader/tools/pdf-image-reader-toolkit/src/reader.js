import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { cleanPdfText, hasUsablePdfText } from './text.js';
import { createOcrWorker } from './ocr.js';

const imageExtensions = new Set(['.bmp', '.jpeg', '.jpg', '.png', '.tif', '.tiff', '.webp']);
const pdfjsBuildDirectory = path.dirname(
  fileURLToPath(import.meta.resolve('pdfjs-dist/legacy/build/pdf.mjs')),
);
const pdfjsRoot = path.resolve(pdfjsBuildDirectory, '../..');

function localResourceDirectory(name) {
  return `${path.join(pdfjsRoot, name).replaceAll('\\', '/')}/`;
}

async function loadCanvas() {
  const canvas = await import('@napi-rs/canvas');
  Object.assign(globalThis, {
    DOMMatrix: canvas.DOMMatrix,
    ImageData: canvas.ImageData,
    Path2D: canvas.Path2D,
  });
  return canvas;
}

async function recognizePdfPage(page, canvas, worker, scale) {
  const viewport = page.getViewport({ scale });
  const output = canvas.createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
  const context = output.getContext('2d');
  await page.render({ canvasContext: context, viewport }).promise;
  const result = await worker.recognize(output.toBuffer('image/png'));
  return result.data.text.trim();
}

async function readPdf(inputPath, options) {
  const data = new Uint8Array(await readFile(inputPath));
  const loadingTask = pdfjs.getDocument({
    data,
    cMapUrl: localResourceDirectory('cmaps'),
    cMapPacked: true,
    standardFontDataUrl: localResourceDirectory('standard_fonts'),
    wasmUrl: localResourceDirectory('wasm'),
  });

  let document;
  try {
    document = await loadingTask.promise;

    if (options.mode !== 'ocr') {
      const textPages = [];
      for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
        const page = await document.getPage(pageNumber);
        try {
          const content = await page.getTextContent();
          textPages.push(cleanPdfText(content.items));
        } finally {
          page.cleanup();
        }
      }

      const text = textPages.filter(Boolean).join('\n\n');
      if (options.mode === 'text' || hasUsablePdfText(text)) {
        return text;
      }
    }

    const canvas = await loadCanvas();
    const worker = await createOcrWorker(options.lang);
    try {
      const textPages = [];
      for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
        const page = await document.getPage(pageNumber);
        try {
          textPages.push(await recognizePdfPage(page, canvas, worker, options.scale));
        } finally {
          page.cleanup();
        }
      }
      return textPages.filter(Boolean).join('\n\n');
    } finally {
      await worker.terminate();
    }
  } finally {
    if (document) {
      await document.destroy();
    }
  }
}

async function readImage(inputPath, options) {
  const worker = await createOcrWorker(options.lang);
  try {
    const result = await worker.recognize(await readFile(inputPath));
    return result.data.text.trim();
  } finally {
    await worker.terminate();
  }
}

export function resolveInputPath(inputPath) {
  return path.resolve(inputPath);
}

export async function readDocument(inputPath, options) {
  const extension = path.extname(inputPath).toLowerCase();
  if (extension === '.pdf') {
    return readPdf(inputPath, options);
  }
  if (imageExtensions.has(extension)) {
    if (options.mode === 'text') {
      throw new Error('The text mode is only available for PDFs.');
    }
    return readImage(inputPath, options);
  }
  throw new Error(`Unsupported file type: ${extension || '(no extension)'}`);
}