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
  if (options.mode === 'jobs') {
    return readJobCards(inputPath, options);
  }

  const worker = await createOcrWorker(options.lang);
  try {
    const result = await worker.recognize(await readFile(inputPath));
    return result.data.text.trim();
  } finally {
    await worker.terminate();
  }
}

function getWordText(word) {
  return typeof word.text === 'string' ? word.text.trim() : '';
}

function isSalaryText(text) {
  return /^\d+(?:\.\d+)?\s*[-–~至]\s*[\dOQIlS]+\s*[kKwW万千]?$/iu.test(text) ||
    /^\d+(?:\.\d+)?\s*[kKwW万千]$/iu.test(text);
}

function containsSalaryText(text) {
  return /\d+(?:\.\d+)?\s*[-–~至]\s*[\dOQIlS]+\s*[kKwW万千]/iu.test(text) ||
    /\d+(?:\.\d+)?\s*[kKwW万千]/iu.test(text);
}

function getOcrLines(data) {
  return (data.blocks ?? []).flatMap((block) =>
    (block.paragraphs ?? []).flatMap((paragraph) => paragraph.lines ?? []),
  );
}

function getFirstTitleLine(data, cardWidth) {
  const lines = getOcrLines(data);
  const firstLine = lines
    .filter((line) => line.text?.trim() || line.words?.length)
    .sort((left, right) => left.bbox.y0 - right.bbox.y0)[0];
  let words = firstLine?.words;

  if (!Array.isArray(words) || words.length === 0) {
    const allWords = Array.isArray(data.words) ? data.words : [];
    if (!allWords.length) {
      return { line: null, words: [] };
    }
    const top = Math.min(...allWords.map((word) => word.bbox.y0));
    const height = Math.max(...allWords.map((word) => word.bbox.y1 - word.bbox.y0));
    words = allWords.filter((word) => word.bbox.y0 <= top + Math.max(4, height * 0.6));
  }

  const titleWords = words
    .filter((word) => {
      const text = getWordText(word);
      const salaryOnRight = word.bbox.x0 >= cardWidth * 0.72 && /\d/u.test(text);
      return text && !isSalaryText(text) && !salaryOnRight;
    })
    .sort((left, right) => left.bbox.x0 - right.bbox.x0);
  return { line: firstLine, words: titleWords };
}

function median(values) {
  if (!values.length) {
    return 0;
  }
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function typicalTextHeight(words) {
  const heights = words.map((word) => word.bbox.y1 - word.bbox.y0).sort((left, right) => left - right);
  return heights[Math.floor((heights.length - 1) * 0.4)] ?? 0;
}

function makeJobFromWords(words) {
  if (!words.length) {
    return null;
  }

  const sortedWords = [...words].sort((left, right) => left.bbox.x0 - right.bbox.x0);
  const titleParts = sortedWords.map(getWordText);
  const title = titleParts.join(titleParts.some((part) => /\p{Script=Han}/u.test(part)) ? '' : ' ');
  if (!title) {
    return null;
  }

  const left = Math.min(...sortedWords.map((word) => word.bbox.x0));
  const right = Math.max(...sortedWords.map((word) => word.bbox.x1));
  const typicalHeight = typicalTextHeight(sortedWords);
  const reliableWords = sortedWords.filter((word) => word.bbox.y1 - word.bbox.y0 <= typicalHeight * 1.5);
  const bboxWords = reliableWords.length ? reliableWords : sortedWords;
  const top = Math.min(...bboxWords.map((word) => word.bbox.y0));
  const bottom = Math.max(...bboxWords.map((word) => word.bbox.y1));
  const confidence = sortedWords.reduce((total, word) => total + (word.confidence ?? 0), 0) / sortedWords.length;
  const x = Math.round(left);
  const y = Math.round(top);
  const width = Math.max(1, Math.round(right - left));
  const height = Math.max(1, Math.round(bottom - top));

  return {
    title,
    confidence: Math.round((confidence / 100) * 100) / 100,
    bbox: { x, y, width, height },
    clickPoint: { x: Math.round(x + width / 2), y: Math.round(y + height / 2) },
  };
}

function detectJobRows(data, frame) {
  const candidates = [];
  const maxSalaryX = frame.width * 0.48;

  for (const line of getOcrLines(data)) {
    const words = (line.words ?? []).filter((word) => getWordText(word));
    for (const salary of words.filter((word) =>
      containsSalaryText(getWordText(word)) && word.bbox.x0 < maxSalaryX && word.bbox.y0 > frame.height * 0.18,
    )) {
      const salaryCenterY = (salary.bbox.y0 + salary.bbox.y1) / 2;
      const titleWords = words.filter((word) => {
        const centerY = (word.bbox.y0 + word.bbox.y1) / 2;
        return word !== salary && word.bbox.x1 <= salary.bbox.x0 && Math.abs(centerY - salaryCenterY) <= 18;
      });
      const job = makeJobFromWords(titleWords);
      if (job && job.bbox.x < frame.width * 0.42) {
        candidates.push({ job, salary, rowY: salaryCenterY, salaryCenterX: (salary.bbox.x0 + salary.bbox.x1) / 2 });
      }
    }
  }

  if (candidates.length < 2) {
    return candidates;
  }

  const tolerance = Math.max(28, frame.width * 0.035);
  const clusters = [];
  for (const candidate of [...candidates].sort((left, right) => left.salaryCenterX - right.salaryCenterX)) {
    let cluster = clusters.find((item) => Math.abs(item.center - candidate.salaryCenterX) <= tolerance);
    if (!cluster) {
      cluster = { center: candidate.salaryCenterX, rows: [] };
      clusters.push(cluster);
    }
    cluster.rows.push(candidate);
    cluster.center = median(cluster.rows.map((row) => row.salaryCenterX));
  }

  const rankedClusters = clusters
    .map((cluster) => {
      const rows = [];
      for (const candidate of cluster.rows.sort((left, right) => left.rowY - right.rowY)) {
        const existingIndex = rows.findIndex((row) => Math.abs(row.rowY - candidate.rowY) < 24);
        if (existingIndex < 0) {
          rows.push(candidate);
        } else if (candidate.job.confidence > rows[existingIndex].job.confidence) {
          rows[existingIndex] = candidate;
        }
      }
      return { rows, center: cluster.center };
    })
    .filter((cluster) => cluster.rows.length)
    .sort((left, right) => right.rows.length - left.rows.length || left.center - right.center);

  const best = rankedClusters[0];
  return best.rows.length >= 2 ? best.rows : candidates;
}

function getCardSurfaceRuns(context, x, startY, endY) {
  const top = Math.max(0, Math.floor(startY));
  const bottom = Math.max(top, Math.ceil(endY));
  const pixels = context.getImageData(x, top, 1, bottom - top).data;
  const runs = [];
  let runStart = null;

  for (let offset = 0; offset < bottom - top; offset += 1) {
    const pixel = offset * 4;
    const isLightCardSurface = pixels[pixel] >= 235 && pixels[pixel + 1] >= 235 && pixels[pixel + 2] >= 235;
    if (isLightCardSurface && runStart === null) {
      runStart = top + offset;
    } else if (!isLightCardSurface && runStart !== null) {
      runs.push({ top: runStart, bottom: top + offset - 1 });
      runStart = null;
    }
  }

  if (runStart !== null) {
    runs.push({ top: runStart, bottom: bottom - 1 });
  }
  return runs;
}

function inferJobListLayout(rows, frame, image, canvasModule) {
  const orderedRows = [...rows].sort((left, right) => left.rowY - right.rowY);
  const titleLeft = Math.min(...orderedRows.map((row) => row.job.bbox.x));
  const salaryRight = Math.max(...orderedRows.map((row) => row.salary.bbox.x1));
  const horizontalPadding = Math.max(8, Math.round(frame.width * 0.0125));
  const left = Math.max(0, titleLeft - horizontalPadding);
  const right = Math.min(frame.width, salaryRight + horizontalPadding);
  const pitches = orderedRows.slice(1).map((row, index) => row.rowY - orderedRows[index].rowY).filter((value) => value > 0);
  const expectedPitch = median(pitches) || frame.height * 0.14;
  const contextCanvas = canvasModule.createCanvas(frame.width, frame.height);
  const context = contextCanvas.getContext('2d');
  context.drawImage(image, 0, 0);

  let matchingRuns = [];
  for (const offset of [5, 10, 16, 24, 32]) {
    const x = Math.min(frame.width - 1, left + offset);
    const runs = getCardSurfaceRuns(context, x, orderedRows[0].rowY - expectedPitch * 0.7, orderedRows.at(-1).rowY + expectedPitch * 0.7);
    const matches = orderedRows.map((row) =>
      runs.find((run) => row.rowY >= run.top && row.rowY <= run.bottom && run.bottom - run.top + 1 < expectedPitch * 1.25),
    );
    if (matches.filter(Boolean).length > matchingRuns.filter(Boolean).length) {
      matchingRuns = matches;
    }
  }

  const detectedRuns = matchingRuns.filter(Boolean);
  const cardHeight = detectedRuns.length ? median(detectedRuns.map((run) => run.bottom - run.top + 1)) : Math.round(expectedPitch * 0.88);
  const gaps = detectedRuns.slice(1).map((run, index) => run.top - detectedRuns[index].bottom - 1).filter((gap) => gap >= 0);
  const cardGap = gaps.length ? Math.round(median(gaps)) : Math.max(0, Math.round(expectedPitch - cardHeight));
  const firstCardTop = detectedRuns[0]?.top ?? Math.max(0, Math.round(orderedRows[0].rowY - expectedPitch * 0.15));
  const lastCardBottom = detectedRuns.at(-1)?.bottom ?? Math.min(frame.height - 1, Math.round(orderedRows.at(-1).rowY + expectedPitch * 0.7));

  return {
    region: {
      x: left,
      y: firstCardTop,
      width: Math.max(1, right - left),
      height: Math.max(1, lastCardBottom - firstCardTop + 1),
    },
    cardHeight: Math.max(1, cardHeight),
    cardGap,
    cards: orderedRows.map((row, index) => ({
      top: matchingRuns[index]?.top ?? Math.max(0, Math.round(row.rowY - cardHeight * 0.15)),
      height: matchingRuns[index]
        ? matchingRuns[index].bottom - matchingRuns[index].top + 1
        : Math.max(1, cardHeight),
    })),
  };
}

async function readAutoDetectedJobs(inputPath, options, image, frame, canvasModule) {
  const worker = await createOcrWorker(options.lang);
  try {
    const result = await worker.recognize(await readFile(inputPath), {}, { blocks: true });
    const rows = detectJobRows(result.data, frame);
    if (!rows.length) {
      throw new Error('Could not automatically locate the Zhipin job list. Use --region and --card-height to calibrate it manually.');
    }

    // Infer the panel rectangle, card height, and inter-card gap locally from OCR boxes and image pixels.
    const layout = inferJobListLayout(rows, frame, image, canvasModule);
    const jobs = [];
    const ocrScale = 2;
    for (const [index, card] of layout.cards.entries()) {
      const crop = canvasModule.createCanvas(layout.region.width * ocrScale, card.height * ocrScale);
      const context = crop.getContext('2d');
      context.drawImage(
        image,
        layout.region.x,
        card.top,
        layout.region.width,
        card.height,
        0,
        0,
        crop.width,
        crop.height,
      );
      const cardResult = await worker.recognize(crop.toBuffer('image/png'), {}, { blocks: true });
      const extracted = createJobResult(
        getFirstTitleLine(cardResult.data, crop.width),
        { ...layout.region, y: 0 },
        card.top,
        ocrScale,
      );
      jobs.push(extracted && extracted.confidence >= rows[index].job.confidence ? extracted : rows[index].job);
    }

    return {
      frame,
      jobs,
    };
  } finally {
    await worker.terminate();
  }
}

function createJobResult({ line, words }, region, cardTop, coordinateScale = 1) {
  if (!words.length) {
    return null;
  }

  const titleParts = words.map(getWordText);
  const title = titleParts.join(titleParts.some((part) => /\p{Script=Han}/u.test(part)) ? '' : ' ');
  if (!title) {
    return null;
  }

  const left = Math.min(...words.map((word) => word.bbox.x0));
  const right = Math.max(...words.map((word) => word.bbox.x1));
  const typicalHeight = typicalTextHeight(line?.words?.length ? line.words : words);
  let top;
  let bottom;
  if (line && line.bbox.y1 - line.bbox.y0 <= typicalHeight * 1.5) {
    top = line.bbox.y0;
    bottom = line.bbox.y1;
  } else {
    const reliableWords = words.filter((word) => word.bbox.y1 - word.bbox.y0 <= typicalHeight * 1.5);
    const boundsWords = reliableWords.length ? reliableWords : words;
    top = Math.min(...boundsWords.map((word) => word.bbox.y0));
    bottom = Math.max(...boundsWords.map((word) => word.bbox.y1));
  }
  const confidence = words.reduce((total, word) => total + (word.confidence ?? 0), 0) / words.length;
  const x = Math.round(region.x + left / coordinateScale);
  const y = Math.round(region.y + cardTop + top / coordinateScale);
  const width = Math.max(1, Math.round((right - left) / coordinateScale));
  const height = Math.max(1, Math.round((bottom - top) / coordinateScale));

  return {
    title,
    confidence: Math.round((confidence / 100) * 100) / 100,
    bbox: { x, y, width, height },
    clickPoint: { x: Math.round(x + width / 2), y: Math.round(y + height / 2) },
  };
}

async function readJobCards(inputPath, options) {
  const canvasModule = await loadCanvas();
  const image = await canvasModule.loadImage(await readFile(inputPath));
  const frame = { width: image.width, height: image.height };
  if (options.target === 'zhipin' && (!options.region || options.cardHeight === null)) {
    return readAutoDetectedJobs(inputPath, options, image, frame, canvasModule);
  }

  const { region, cardHeight, cardGap } = options;
  if (
    region.x + region.width > image.width ||
    region.y + region.height > image.height ||
    cardHeight > region.height
  ) {
    throw new Error(`The calibrated region or card height exceeds the image frame (${image.width}x${image.height}).`);
  }

  const worker = await createOcrWorker(options.lang);
  try {
    const jobs = [];
    const stride = cardHeight + cardGap;
    for (let cardTop = 0; cardTop + cardHeight <= region.height; cardTop += stride) {
      const crop = canvasModule.createCanvas(region.width, cardHeight);
      const context = crop.getContext('2d');
      context.drawImage(
        image,
        region.x,
        region.y + cardTop,
        region.width,
        cardHeight,
        0,
        0,
        region.width,
        cardHeight,
      );
      const result = await worker.recognize(crop.toBuffer('image/png'), {}, { blocks: true });
      const job = createJobResult(getFirstTitleLine(result.data, region.width), region, cardTop);
      if (job) {
        jobs.push(job);
      }
    }

    return {
      frame,
      jobs,
    };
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
    if (options.mode === 'jobs') {
      throw new Error('The jobs mode is only available for screenshots and other image files.');
    }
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