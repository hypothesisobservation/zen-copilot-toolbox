import { createRequire } from 'node:module';
import { copyFile, mkdir } from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWorker } from 'tesseract.js';

const require = createRequire(import.meta.url);
const toolkitRoot = fileURLToPath(new URL('../', import.meta.url));
const modelCachePath = path.join(toolkitRoot, '.cache', 'tessdata');

async function prepareLanguageData(languages) {
  await mkdir(modelCachePath, { recursive: true });

  for (const language of languages) {
    const modelPackage = require(`@tesseract.js-data/${language}`);
    const sourcePath = path.join(modelPackage.langPath, `${language}.traineddata.gz`);
    const destinationPath = path.join(modelCachePath, `${language}.traineddata.gz`);
    await copyFile(sourcePath, destinationPath, constants.COPYFILE_EXCL).catch((error) => {
      if (error.code !== 'EEXIST') {
        throw error;
      }
    });
  }
}

export async function createOcrWorker(languageCodes) {
  const languages = languageCodes.split('+');
  await prepareLanguageData(languages);

  const coreRoot = path.dirname(require.resolve('tesseract.js-core'));

  return createWorker(languageCodes, 1, {
    corePath: coreRoot,
    langPath: modelCachePath,
    cachePath: modelCachePath,
    cacheMethod: 'write',
    gzip: true,
    logger: () => {},
  });
}