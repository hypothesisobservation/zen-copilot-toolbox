export const supportedLanguages = new Set(['eng', 'chi_sim']);
export const supportedModes = new Set(['auto', 'text', 'ocr']);

export function parseArguments(args) {
  const options = {
    input: null,
    output: null,
    lang: 'eng+chi_sim',
    mode: 'auto',
    scale: 2,
    help: false,
  };

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];

    if (argument === '--help' || argument === '-h') {
      options.help = true;
      continue;
    }

    const optionNames = {
      '--input': 'input',
      '-i': 'input',
      '--output': 'output',
      '-o': 'output',
      '--lang': 'lang',
      '--mode': 'mode',
      '--scale': 'scale',
    };
    const optionName = optionNames[argument];

    if (!optionName) {
      throw new Error(`Unknown option: ${argument}`);
    }

    const value = args[index + 1];
    if (!value || value.startsWith('--')) {
      throw new Error(`Missing value for ${argument}`);
    }
    index += 1;

    if (optionName === 'scale') {
      const scale = Number(value);
      if (!Number.isFinite(scale) || scale < 1 || scale > 4) {
        throw new Error('--scale must be a number from 1 to 4');
      }
      options.scale = scale;
      continue;
    }

    options[optionName] = value;
  }

  if (!options.help && !options.input) {
    throw new Error('An input file is required. Use --input <path>.');
  }

  if (!supportedModes.has(options.mode)) {
    throw new Error(`Unsupported mode "${options.mode}". Use auto, text, or ocr.`);
  }

  const languages = options.lang.split('+');
  if (languages.some((language) => !supportedLanguages.has(language))) {
    throw new Error('Supported OCR languages are eng and chi_sim. Combine them with +.');
  }
  if (new Set(languages).size !== languages.length) {
    throw new Error('Each OCR language may only be specified once.');
  }

  return options;
}

export function getUsage() {
  return [
    'Usage: npm run read -- --input <file> [options]',
    '',
    'Options:',
    '  -i, --input <path>   PDF or image to read',
    '  -o, --output <path>  Write text to a file instead of stdout',
    '      --lang <codes>   OCR languages: eng, chi_sim, or eng+chi_sim',
    '      --mode <mode>    auto (default), text, or ocr',
    '      --scale <number> PDF OCR render scale from 1 to 4 (default: 2)',
    '  -h, --help           Show this help',
  ].join('\n');
}