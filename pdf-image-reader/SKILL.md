---
name: pdf-image-reader
description: Extract text from PDFs, scanned PDFs, screenshots, and images using a local toolkit with English and Simplified Chinese OCR. Use when asked to read, extract, summarize, or analyze these files, including requests to 读取PDF、扫描件、图片、截图、提取文字 or perform OCR.
argument-hint: "[PDF or image path] [reading or extraction request]"
---

# PDF and image reader

## Local toolkit

Resolve these paths relative to the directory containing this `SKILL.md` (the skill root), not relative to the active business project or the current terminal directory:

- Toolkit directory: `tools/pdf-image-reader-toolkit/`
- CLI entry point: `tools/pdf-image-reader-toolkit/src/cli.js`

The toolkit stays separate from the active business project. Do not copy its dependencies, language models, or cache into the business project.

## Workflow

1. Identify only the files needed for the user's request. Resolve relative input paths against the active business project, not the toolkit or skill directory. If the file or project is ambiguous, ask for clarification instead of scanning unrelated directories.
2. Confirm the input and CLI exist and Node.js is at least 22.13. Respect file-access and command approvals. If dependencies are missing, report the problem and obtain permission before running `npm ci` with the toolkit directory as the working directory.
3. Set the command working directory to the skill root and run the CLI using an absolute input path. Quote paths containing spaces:

   ```bash
   node "tools/pdf-image-reader-toolkit/src/cli.js" \
     --input "<absolute input path>" \
     --mode auto \
     --lang eng+chi_sim
   ```