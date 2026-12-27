#!/usr/bin/env node

import { access, writeFile } from 'node:fs/promises';
import { parseArguments, getUsage } from './options.js';
import { readDocument, resolveInputPath } from './reader.js';

async function main() {
  let options;
  try {
    options = parseArguments(process.argv.slice(2));
  } catch (error) {
    console.error(`Error: ${error.message}\n\n${getUsage()}`);
    process.exitCode = 2;
    return;
  }

  if (options.help) {
    console.log(getUsage());
    return;
  }

  const inputPath = resolveInputPath(options.input);
  try {
    await access(inputPath);
    const text = await readDocument(inputPath, options);
    if (options.output) {
      await writeFile(resolveInputPath(options.output), `${text}\n`, 'utf8');
      console.log(`Extracted text written to ${resolveInputPath(options.output)}`);
    } else {
      console.log(text);
    }
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exitCode = 1;
  }
}

await main();