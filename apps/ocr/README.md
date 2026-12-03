# OCR service (`apps/ocr`)

Internal service that reads receipt photos and scanned PDFs: **RapidOCR** with the **PP-OCRv5** models (ONNX Runtime, CPU), preprocessing with OpenCV, PDFs with `pypdfium2` and QR/barcodes with `zxing-cpp`. Only Finnit's API calls it, over the internal network; it has no public domain. Design and results: [`docs/architecture/document-ocr.md`](../../docs/architecture/document-ocr.md). Deployment: [`docs/operations/deployment.md`](../../docs/operations/deployment.md#ocr-internal-service).

It's Python, not a pnpm workspace package (it has no `package.json`), so pnpm and turbo ignore it.

## HTTP contract

Every endpoint except `/health` requires `Authorization: Bearer <OCR_SERVICE_TOKEN>` (constant-time comparison; missing or wrong: `401`). Without `OCR_SERVICE_TOKEN` the service doesn't start.

| Method and route | Input | Response |
|---|---|---|
| `GET /health` | — | `{"status":"ok","engine":"rapidocr","models":"PP-OCRv5"}` (200 only with the models loaded) |
| `POST /v1/image` | multipart `file`: JPEG, PNG, WEBP or HEIC, max 15 MB | `{"width","height","lines":[{"text","confidence","box"}],"qr":[{"text","format"}],"timingsMs":{"decode","preprocess","ocr","qr","total"}}` |
| `POST /v1/pdf` | multipart `file` (PDF, max 15 MB) and optional `maxPages` (1–50, default 10) | `{"pages":[{"page","width","height","lines","qr"}],"timingsMs":{...}}` |

- `lines` come in reading order (top→bottom, left→right). Fragments of the same row (for example `TOTAL` and `$116.00`) are joined into one line separated by spaces. `box` is the 4 corners `[[x,y],…]` (top left, top right, bottom right, bottom left) in the coordinates of the image that was read: in `/v1/image`, the photo already oriented, cropped and scaled (`width` × `height`); in `/v1/pdf`, the rendered page.
- `confidence` is between 0 and 1. `qr[].format` is zxing's name (`QRCode`, `EAN13`, `Code128`…); `text` is the raw content (for a CFDI, the SAT URL with `re`, `rr`, `tt`, `id` and `fe`).
- The type is detected from the bytes, not from the name or the `Content-Type`.
- Errors, always JSON `{"error": "<code>", "message": "..."}`:

| HTTP | `error` | When |
|---|---|---|
| 400 | `invalid_request`, `missing_file`, `empty_file`, `invalid_max_pages` | Malformed multipart, no `file`, empty file, `maxPages` out of range |
| 401 | `unauthorized` | Missing or wrong token |
| 413 | `payload_too_large`, `image_too_large` | Over 15 MB, or over 60 megapixels |
| 415 | `unsupported_media_type` | Not a supported image (or not a PDF on `/v1/pdf`) |
| 422 | `invalid_image`, `invalid_pdf` | Can't be decoded, or a damaged / password-protected PDF |
| 503 | `busy` | Waited more than `OCR_REQUEST_TIMEOUT_SECONDS` for a turn |
| 504 | `timeout` | Reading didn't finish in time |
| 500 | `internal_error` | Unexpected error (no details in the response) |

## Photo preprocessing

1. EXIF orientation; large JPEGs are decoded at 1/2, 1/4 or 1/8 (long side ≥ 2000 px).
2. Receipt crop and perspective correction **only** when the outline is detected with confidence (convex quadrilateral, 25–95 % of the photo, angles of 60–120°, paper lighter than the background). Otherwise the whole photo is used.
3. Long side to 1600 px (small images are upscaled up to 2×).
4. Grayscale + CLAHE (local contrast). No binarization: the PP-OCRv5 models lose accuracy with thresholded images.
5. QR/barcodes with zxing-cpp on the decoded image and on the preprocessed one.

PDFs are rendered at `OCR_PDF_DPI` (200) without preprocessing or the orientation classifier.

## Configuration

| Variable | Default | Use |
|---|---|---|
| `OCR_SERVICE_TOKEN` | — (required) | Token shared with the API (`openssl rand -hex 32`) |
| `OCR_MAX_CONCURRENCY` | `1` | Simultaneous OCR jobs (bounds memory) |
| `OCR_REQUEST_TIMEOUT_SECONDS` | `30` | Max time for an image, and for waiting for a turn |
| `OCR_PDF_TIMEOUT_SECONDS` | `300` | Max time for a PDF (about 5–10 s per page) |
| `OCR_MAX_UPLOAD_MB` | `15` | Max file size |
| `OCR_PDF_DPI` | `200` | Render resolution; `150` uses ~25 % less memory |
| `OCR_PDF_MAX_PAGES` | `50` | Max accepted in `maxPages` |
| `OCR_THREADS` | `0` (all cores) | ONNX Runtime threads. With a CPU limit, set it to the limit (ONNX Runtime doesn't see the quota) |
| `OCR_USE_CLS` | `true` | Line orientation classifier on photos |
| `PORT` | `8090` | Container port |

A single uvicorn worker: the models load once and jobs go through a semaphore. If a request times out, its job keeps the turn until it finishes, so memory isn't exceeded.

## Development

```bash
# Image and local service (port 8090 only on 127.0.0.1, token dev-ocr-token)
docker compose up -d --build ocr
curl -s localhost:8090/health
curl -s -H 'Authorization: Bearer dev-ocr-token' -F file=@ticket.jpg localhost:8090/v1/image

# Tests (synthetic images generated in the tests; never real receipts in the repo)
docker build --target test -t finnit-ocr:test apps/ocr && docker run --rm finnit-ocr:test

# Image smoke test (the same one CI runs)
docker build -t finnit-ocr:local apps/ocr && apps/ocr/scripts/smoke-test.sh finnit-ocr:local
```

Without Docker (Python 3.12):

```bash
cd apps/ocr
python3.12 -m venv .venv
.venv/bin/pip install setuptools==84.0.0 wheel==0.48.0
.venv/bin/pip install --no-deps --no-build-isolation -r requirements.txt -r requirements-dev.txt
.venv/bin/python scripts/download_models.py models.json .models && cp models.json .models/
OCR_MODELS_DIR=.models .venv/bin/python -m pytest
OCR_MODELS_DIR=.models OCR_SERVICE_TOKEN=dev .venv/bin/uvicorn app.main:app --port 8090
```

### Dependencies and models

- `requirements.txt` pins the **whole** dependency tree and is installed with `--no-deps`: `rapidocr` declares `opencv-python` (with GUI) and we use `opencv-python-headless`. When updating, resolve in an arm64 `python:3.12` container and pick versions published at least two weeks ago.
- `models.json` pins the models' URLs and sha256 (detection `ch_PP-OCRv5_det_mobile`, orientation `ch_PP-LCNet_x0_25_textline_ori_cls_mobile`, recognition `latin_PP-OCRv5_rec_mobile`, which covers Spanish). They're downloaded when building the image and the download fails if the hash doesn't match. Models are not committed to the repo.

## Benchmark

`scripts/benchmark.sh` starts the image with a memory limit, sends files and reports latency, server timings, idle and peak memory, without printing the text read. Instructions for the server in [`docs/operations/deployment.md`](../../docs/operations/deployment.md#ocr-internal-service).
