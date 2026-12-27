---
name: pdf-image-reader
description: Extract text from PDFs, scanned PDFs, screenshots, and images using a local toolkit with English and Simplified Chinese OCR. Use when asked to read, extract, summarize, or analyze these files, including requests to 读取PDF、扫描件、图片、截图、提取文字 or perform OCR.
argument-hint: "[PDF or image path] [reading or extraction request]"
---

# PDF and image reader

## Local toolkit

Toolkit directory:
`/Users/8234813/Library/CloudStorage/OneDrive-StandardCharteredBank/Documents/Git/zen-copilot-toolbox/pdf-image-reader/tools/pdf-image-reader-toolkit`

CLI entry point:
`/Users/8234813/Library/CloudStorage/OneDrive-StandardCharteredBank/Documents/Git/zen-copilot-toolbox/pdf-image-reader/tools/pdf-image-reader-toolkit/src/cli.js`

The toolkit stays separate from the active business project. Do not copy its dependencies, language models, or cache into the business project. If the toolkit moves, update both paths above and the command below.

## Workflow

1. Identify only the files needed for the user's request. Resolve relative input paths against the active business project, not the toolkit or skill directory. If the file or project is ambiguous, ask for clarification instead of scanning unrelated directories.
2. Confirm the input and CLI exist and Node.js is at least 22.13. Respect file-access and command approvals. If dependencies are missing, report the problem and obtain permission before running `npm ci` in the toolkit directory.
3. Run the CLI from the business project directory, using an absolute input path and quoting paths containing spaces:

   ```bash
   node "/Users/8234813/Library/CloudStorage/OneDrive-StandardCharteredBank/Documents/Git/zen-copilot-toolbox/pdf-image-reader/tools/pdf-image-reader-toolkit/src/cli.js" \
     --input "<absolute input path>" \
     --mode auto \
     --lang eng+chi_sim