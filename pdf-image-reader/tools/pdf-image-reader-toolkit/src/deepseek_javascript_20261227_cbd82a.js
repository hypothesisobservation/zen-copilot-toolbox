import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { cleanPdfText, hasUsablePdfText } from './text.js';
import { createOcrWorker } from './ocr.js';

const imageExtensions = new Set(['.bmp', '.jpeg', '.jpg', '.png', '.tif', '.tiff', '.webp']);
const pdfjsRoot = path.resolve(path.dirname(fileURLToPath(import.meta.resolve('pdfjs-dist'))), '..');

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