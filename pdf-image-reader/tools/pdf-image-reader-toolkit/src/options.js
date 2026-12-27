export const supportedLanguages = new Set(['eng', 'chi_sim']);
export const supportedModes = new Set(['auto', 'text', 'ocr', 'jobs']);

export function parseArguments(args) {
  const options = {
    input: null,
    output: null,
    target: null,
    lang: 'eng+chi_sim',
    mode: 'auto',
    scale: 2,
    region: null,
    cardHeight: null,
    cardGap: 0,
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
      '--target': 'target',
      '--lang': 'lang',
      '--mode': 'mode',
      '--scale': 'scale',
      '--region': 'region',
      '--card-height': 'cardHeight',
      '--card-gap': 'cardGap',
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

    if (optionName === 'region') {
      const coordinates = value.split(',').map(Number);
      if (
        coordinates.length !== 4 ||
        coordinates.some((coordinate) => !Number.isInteger(coordinate)) ||
        coordinates[0] < 0 ||
        coordinates[1] < 0 ||
        coordinates[2] < 1 ||
        coordinates[3] < 1
      ) {
        throw new Error('--region must be x,y,width,height using non-negative pixel coordinates');
      }
      options.region = {
        x: coordinates[0],
        y: coordinates[1],
        width: coordinates[2],
        height: coordinates[3],
      };
      continue;
    }

    if (optionName === 'cardHeight' || optionName === 'cardGap') {
      const number = Number(value);
      if (!Number.isInteger(number) || number < (optionName === 'cardHeight' ? 1 : 0)) {
        throw new Error(`--${argument.slice(2)} must be a ${optionName === 'cardHeight' ? 'positive' : 'non-negative'} integer`);
      }
      options[optionName] = number;
      continue;
    }

    options[optionName] = value;
  }

  if (!options.help && !options.input) {
    throw new Error('An input file is required. Use --input <path>.');
  }

  if (!supportedModes.has(options.mode)) {
    throw new Error(`Unsupported mode "${options.mode}". Use auto, text, ocr, or jobs.`);
  }

  if (options.target === 'zhipin') {
    options.mode = 'jobs';
  }

  if (options.mode === 'jobs' && options.target !== 'zhipin' && (!options.region || options.cardHeight === null)) {
    throw new Error('The jobs mode requires calibrated --region x,y,width,height and --card-height <pixels>.');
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
    '      --target <name>  zhipin auto-detects job cards locally; otherwise generic OCR',
    '      --lang <codes>   OCR languages: eng, chi_sim, or eng+chi_sim',
    '      --mode <mode>    auto (default), text, ocr, or jobs (images)',
    '      --scale <number> PDF OCR render scale from 1 to 4 (default: 2)',
    '      --region <rect>  Job region override as x,y,width,height (screen pixels)',
    '      --card-height <px>  Job card height override (jobs mode)',
    '      --card-gap <px>  Vertical gap between cards (default: 0)',
    '                       jobs mode returns JSON with titles, confidence, bbox, and clickPoint',
    '  -h, --help           Show this help',
  ].join('\n');
}