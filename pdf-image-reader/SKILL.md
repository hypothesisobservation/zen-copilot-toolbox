---
name: pdf-image-reader
description: Extract text from PDFs, scanned PDFs, screenshots, and images using local English and Simplified Chinese OCR. With target=zhipin, automatically detect the job-list panel and cards locally and return job titles with screen coordinates. Use when asked to read, extract, summarize, or analyze PDFs or images, including requests to 读取PDF、扫描件、图片、截图、提取文字、识别职位 or perform OCR.
argument-hint: "[target=zhipin] [PDF or image path] [reading or extraction request]"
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
3. If the invocation includes `target=zhipin`, use the specialized fully local screenshot workflow:
  - Require an image/screenshot input. If the user supplied a PDF, ask for or locate a screenshot instead; this target is image-only.
  - Pass the screenshot path and `--target zhipin` only. The local toolkit reads the image frame dimensions, OCRs the full screenshot locally, identifies repeated left-column salary/title rows, estimates the list panel and card boundaries from OCR word boxes and screenshot pixels, and returns each first-line job title. No model service, network OCR, or manual region/card-size calibration is used.
  - Set the command working directory to the skill root and use an absolute image path. Return the CLI's JSON result, preserving full-screen pixel coordinates and fields `frame`, `jobs[].title`, `confidence`, `bbox`, and `clickPoint`.
4. For all other invocations, preserve the general-purpose PDF/image OCR behavior and use the requested reading mode (default `auto`):

   ```bash
   node "tools/pdf-image-reader-toolkit/src/cli.js" \
     --input "<absolute input path>" \
     --mode auto \
     --lang eng+chi_sim
   ```

  Do not activate job-card extraction unless the target is `zhipin` (or the user explicitly requests the legacy `jobs` mode). With no target, keep the general OCR behavior unchanged.