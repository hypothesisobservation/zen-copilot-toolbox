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
    const result = await readDocument(inputPath, options);
    const output = typeof result === 'string' ? result : JSON.stringify(result, null, 2);
    if (options.output) {
      await writeFile(resolveInputPath(options.output), `${output}\n`, 'utf8');
      console.log(`Extracted ${options.mode === 'jobs' ? 'job data' : 'text'} written to ${resolveInputPath(options.output)}`);
    } else {
      console.log(output);
    }
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exitCode = 1;
  }
}

await main();