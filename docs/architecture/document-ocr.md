# Receipt and statement extraction (OCR)

Research and plan for two features:

1. **Receipt photo → transaction**: the user takes a photo of the receipt and Finnit proposes the transaction.
2. **PDF statements**: support scanned PDFs and more banks without depending on AI.

Design rule: **local extraction (open source, on our server) comes first; AI is only the fallback**, and it's used only when a deterministic check says local extraction failed or is incomplete.

## Decision summary

| Question | Decision |
|---|---|
| OCR engine | **RapidOCR** with the **PP-OCRv5** models (PaddleOCR) in ONNX format |
| Where it runs | Our own `ocr` container (Python + FastAPI), only on the internal network; the API calls it over HTTP |
| Digital PDFs | No OCR: text from the PDF's text layer (`unpdf`, as today) |
| Scanned PDFs | Rasterize → OCR → the same local parsers |
| Receipts | CFDI QR → OCR → rules → draft the user confirms |
| AI fallback | Only if the statement doesn't balance or the receipt is missing total/date; for receipts the OCR **text** is sent, not the image |

## OCR engine comparison

Context: we can install anything in Docker, but production is a Hetzner **CAX11 (arm64, no GPU)** shared with the API, two PostgreSQL databases and other projects. What matters: accuracy on photos of thermal receipts in Spanish, CPU/RAM usage, arm64 support and license.

| Engine | License | Accuracy on receipt photos | CPU / RAM | arm64 | Verdict |
|---|---|---|---|---|---|
| **RapidOCR** (PP-OCRv5 models on ONNX Runtime) | Apache-2.0 | High (same models as PaddleOCR) | Light; ~3× faster than native PaddleOCR on CPU in an x86 test | ONNX Runtime wheels for aarch64; there are ports running on ARM (to validate) | ✅ **Chosen** |
| PaddleOCR (native, PaddlePaddle) | Apache-2.0 | High; better field extraction in the receipt benchmark | Heavy (full PaddlePaddle framework) | PaddlePaddle support on aarch64 less clear | Same models, more cost. Alternative if RapidOCR fails |
| Tesseract 5 (`spa`) / OCRmyPDF | Apache-2.0 / MPL-2.0 | Low on unprocessed photos; good on clean scans | Very light | Yes (Debian package) | Good for clean scanned PDFs, not for receipts |
| docTR | Apache-2.0 | Good text, but the worst field extraction in the benchmark | Heavy (PyTorch or TensorFlow) | Yes, with PyTorch | Not worth the weight |
| EasyOCR | Apache-2.0 | Medium | Heavy (PyTorch), slow on CPU | Yes | Discarded |
| Surya | GPL-3.0 + weights with a restricted commercial license | High | Heavy; meant for GPU | — | Discarded for its license |
| Docling / Marker / MinerU | MIT / GPL / AGPL | — (they convert documents; they use an OCR inside) | Very heavy | Partial | Not needed: bank PDFs already have text |
| ML Kit v2 / Apple Vision (on the phone) | Proprietary, free | High | Runs on the device | — | Optional later (phase 5) for an offline preview |

**Why RapidOCR:** it's the best open source accuracy for photos (PaddleOCR's models, which support Spanish since multilingual PP-OCRv5) without carrying the PaddlePaddle framework. It runs on CPU with ONNX Runtime, which publishes arm64 builds. The library includes an orientation classifier (rotated text), and the models converted to ONNX are Apache-2.0 licensed.

**Measured in phase 0** (see [results](#phase-0-results-local)): on arm64 with 2 CPUs, 2–4 s per receipt, ~160 MB idle and ~0.6 GB peak. The measurement still needs repeating on the CAX11 with `apps/ocr/scripts/benchmark.sh`.

### Why a separate container and not inside the API

- The API's image (Node, `bookworm-slim`) stays small and its startup doesn't change (`prisma migrate deploy`).
- OCR uses a lot of CPU: with its own memory and CPU limit in Dokploy, it can't bring the API down.
- The most solid OCR ecosystem is in Python (RapidOCR, OpenCV, `pypdfium2`, `zxing-cpp`).
- No public domain: only reachable on Dokploy's internal network and in local `docker-compose`.

## PDF statements

### How it works today

`StatementParserRegistry.parse` ([statement-parser.registry.ts](../../apps/api/src/modules/statements/parsing/statement-parser.registry.ts)):

1. Extracts the text with `unpdf` (`extractPdfText`).
2. Uses the first local parser whose `canParse` accepts the text (only `banamex_v1` today).
3. If none applies, uses `AiStatementParser`.

Then `StatementsService.process` computes `checkStatement` (previous balance + charges − credits = balance at the cut-off) and stores it in `computedTotal` and `difference`.

### Gaps

- **Scanned PDF:** `extractPdfText` returns empty text, no parser recognizes it and it goes straight to AI.
- **Local parser that extracts badly:** if `canParse` accepts the PDF, the result is used even if `checkStatement` says it doesn't balance. AI never steps in.
- **One bank = one class:** the Banamex parser works with plain text and regular expressions. Each new bank is new code.

### Proposed design

```
PDF ─► texto (unpdf) ─► ¿hay texto? ── no ─► OCR (servicio ocr) ─┐
                            │ sí                                 │
                            ▼                                    ▼
                     parser local (canParse) ◄───────────────────┘
                            │
                     checkStatement ── cuadra ─► needs_review
                            │ no cuadra / sin parser
                            ▼
                    IA (si statement_parsing está habilitada)
                            │
                     checkStatement ─► needs_review (con la diferencia visible)
```

(In the diagram: "¿hay texto?" = is there text?; "sí" = yes; "cuadra" = balances; "no cuadra / sin parser" = doesn't balance / no parser; "IA" = AI.)

- **Validation as the trigger:** AI steps in only if the local result doesn't balance (within `BALANCE_TOLERANCE`). If AI doesn't balance either, we keep the result with the smaller `|difference|` and it's marked for review.
- **Scanned PDF:** detected by little text per page. The `ocr` service rasterizes (`pypdfium2`, 200 dpi), runs OCR and returns lines rebuilt from coordinates. They go through the same parsers.
- **Bank profiles (when the second bank arrives):** use the coordinates pdf.js already returns (`getTextContent`) to build rows and columns, and describe each bank with configuration (text that identifies it, the columns' x ranges, date format, sign rule) instead of a class with regular expressions.
- **The statement's CFDI XML:** Banamex issues its statements as CFDI 4.0, but we didn't find an XML download for individuals (corporate BancaNet only exports TXT/CSV). Discarded for now.

## Receipt photos

### What can be extracted without AI

Reliably: **total, date, merchant (by RFC or by name) and VAT**. Item lines are fragile (abbreviations, misaligned columns, thermal paper). Scope: **one receipt = one transaction**, without a breakdown.

### Pipeline

1. **CFDI QR** (no OCR): if it's a printed invoice, the SAT QR carries `re` (issuer's RFC), `rr` (receiver's RFC), `tt` (total), `id` (UUID) and `fe` (last 8 characters of the seal). It's decoded with `zxing-cpp` in the `ocr` service. With a valid QR, the total and the RFC are exact.
2. **Preprocessing** (OpenCV): receipt crop, perspective correction, grayscale and adaptive threshold, and downscaling to ~1600 px on the long side.
3. **OCR** (RapidOCR): lines with their box and confidence.
4. **Rules** (in the API, TypeScript, with unit tests):
   - Total: amount on the `TOTAL` line; `SUBTOTAL`, `IVA`, `CAMBIO`, `EFECTIVO`, `PAGO`, `TARJETA` are discarded. Tie-break: the largest amount below the items block.
   - Date: `dd/mm/aaaa`, `dd-mm-aa`, `dd-mmm-aaaa`, `aaaa-mm-dd`; it can't be in the future.
   - Merchant RFC: `[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}` (we already use a similar pattern in the Banamex parser).
   - Merchant: RFC → name → category table, fed by the user's confirmations. Without an RFC, the first line with letters in the header is used.
   - Payment method: the card's last 4 digits, if they show, to suggest the account.
   - Templates for the most common chains (OXXO, Walmart, Soriana, Costco, gas stations), if the generic rules aren't enough.
5. **Confidence:** high if there's a total and a date, and the total matches subtotal + VAT or the QR. Low if either is missing.
6. **AI fallback:** only with low confidence and the `receipt_parsing` feature enabled. The **OCR text** is sent with a JSON schema (cheaper and without sending the image).
7. **A draft, not a transaction:** the user reviews and confirms. On confirming:
   - It looks for an existing movement on the same account, with the same amount (±0.01) and date ±3 days (for example, one that came from Syncfy or a statement). If it exists, the photo is **attached** to that movement and no new one is created, so the expense isn't counted twice.
   - If not, the transaction is created and the photo stays as an attachment (`users/<userId>/attachments/...`, as `POST /transactions/:id/attachments` already works).

## Screenshots of movements

A screenshot of the banking app's movement list (e.g. Banamex: "Clásica Banamex \*\*482", rows "Netflix $299.00" / "02 Nov En proceso") records several movements at once.

- **OCR:** the same `/v1/image`. With the sample screenshot the receipt crop doesn't get in the way: each visual row comes out as a line with its position and confidence.
- **Rules** (`apps/api/src/modules/screenshots/screenshot-rules.ts`, tested with the OCR's real output):
  - the account is the line with `**` + 3 or 4 digits before the movements;
  - a movement is a line that ends in an amount, and the next one has the date (day and month; the year is the most recent one that isn't in the future) and the status ("En proceso");
  - tabs, headers ("Anteriores"), counts and logos are ignored;
  - what isn't read, or is read with low confidence, is marked for review.
- **AI fallback** (`screenshot_parsing`, off by default): only when the rules don't form movements or more than half need review. The text is sent with its vertical position, never the image.
- **Duplicates:**
  - the same image again returns the same import (`fileHash`);
  - each line is compared with what's already recorded on the account, from any source (`reconcileLines`'s `screenshot` scope);
  - on saving, a stable `externalId` per row (`screenshot:<cuenta>:<día>:<monto>:<dirección>:<comercio>:<n>`) prevents creating it twice.
- **"En proceso":** saved with `Transaction.inProcess`; they count in the balance. When Syncfy brings the applied movement they're linked even if the amount or date changes a little (see `docs/product/features.md`).

## Task list

### Phase 0: test with real data (before building)

- [ ] Gather a local test set, outside the repo: 30 receipt photos (OXXO, supermarkets, gas stations, restaurants, invoices with QR), 3 digital statements and 2 scanned ones. *For now: 5 real photos and 1 Banamex statement in `apps/api/test/fixtures/private/` (ignored by git).*
- [ ] A script that runs RapidOCR (PP-OCRv5) and Tesseract on the set and reports, per receipt, whether the total, date and RFC came out right. *Done for RapidOCR with the 5 photos (results below); Tesseract and a bigger set are missing.*
- [ ] Measure on the CAX11 (arm64): idle and loaded RAM, and seconds per image and per page. *Measured locally (arm64, below); on the server, with `apps/ocr/scripts/benchmark.sh` (see `docs/operations/deployment.md`).*
- [x] Decide: confirm RapidOCR or switch to native PaddleOCR. **RapidOCR confirmed** with the local data; review if the CAX11 timings come out more than 3× worse.

#### Phase 0 results (local)

Environment: Mac with Apple Silicon (arm64), Docker Desktop (10 vCPU, 8 GB VM, kernel 6.12), `finnit-ocr` image built from `apps/ocr` (RapidOCR 3.9.2, ONNX Runtime 1.30.0, PP-OCRv5 mobile models: `ch` detection, `latin` recognition, line orientation classifier). Container with `--memory 1g`. The "2 CPU" column uses `--cpus 2` and `OCR_THREADS=2` to resemble the CAX11 (2 Neoverse-N1 vCPUs, slower per core than an M-series: to confirm on the server).

**Receipt photos** (12 MP phone photos; total server time, average of 3 warm runs; the first run wasn't slower):

| Receipt | Lines | 2 CPU | 1 CPU | TOTAL with amount | Date | RFC | QR |
|---|---|---|---|---|---|---|---|
| 1 | 26 | 2.0 s | 3.5 s | yes | yes | yes | no (it has none) |
| 2 | 32 | 2.0 s | 3.5 s | yes | yes | no (no RFC was found) | no (it has none) |
| 3 | 38 | 2.4 s | 4.6 s | yes | yes (`dd/MMM./aaaa`) | yes | yes (not a CFDI one) |
| 4 | 66 | 3.9 s | 7.7 s | yes | yes | yes | no (it has none) |
| 5 | 38 | 3.0 s | 5.1 s | yes | yes | yes | no: the CFDI QR was cut off in the photo; the printed verification URL does come out in the text |

- Time breakdown (2 CPU): decoding ~0.1 s, preprocessing < 0.05 s, QR ~0.1–0.15 s and OCR the rest; within OCR, recognition is ~80 %. Time grows with the receipt's number of lines.
- Without a CPU limit (10 cores) it isn't faster: 1.3–4.9 s. **With a CPU limit, `OCR_THREADS` must equal the limit**: ONNX Runtime sizes its threads by the visible cores, not by the quota, and with 10 threads on 2 CPUs latency goes up 3–4×.
- The perspective crop applied to 1 of 5 photos; on the others (a hand in the photo, the receipt filling the frame) the whole photo was used, as expected.
- Variants tried on the 5 photos: color, gray, CLAHE 1.0 and CLAHE 2.0 (chosen: 5/5 totals and 5/5 dates, and the fastest); long side 1600 px vs 1280 px (same hits, 1600 stays); recognition batch 6, 12 and 24 (6 is the fastest).
- For phase 3's rules: dates `dd/mm/aaaa`, `dd-mm-aaaa` and `dd/MMM./aaaa` (abbreviated month **with a period**) show up; OCR sometimes confuses letter and digit inside an RFC (`O`/`0`, `I`/`1`), so it's worth normalizing by position before validating.

**Banamex statement** (10-page digital PDF; it has a text layer, OCR was measured anyway):

| Render | Time (2 CPU) | Lines | Memory peak |
|---|---|---|---|
| 200 dpi (default) | 72.6 s (~7 s per page) | 489 | ~0.80 GB |
| 150 dpi (`OCR_PDF_DPI=150`) | 64.0 s | 488 | ~0.57 GB |

Against the PDF's text layer (pages 1–3): 102 of 102 amounts were found, at 150 and at 200 dpi.

**Container memory:**

| Moment | Memory |
|---|---|
| Idle, with the models loaded | ~160 MB |
| Peak at startup (loading models) | ~430 MB (cgroup, includes file cache) |
| Peak processing photos | 470–530 MB (`docker stats`), 535–585 MB (cgroup `memory.peak`) |
| Peak processing the PDF at 200 dpi | ~800 MB (`docker stats`), ~840 MB (cgroup) |
| After a run | 130–340 MB (the allocator doesn't give everything back to the system) |

The image is ~166 MB compressed (what's downloaded) and ~450 MB uncompressed; it starts and is ready in 3–4 s.

**Recommendation for Dokploy** (shared 4 GB server): `finnit-ocr` with a **1 GB** memory limit and **256 MB** reservation, CPU limit **1** with `OCR_THREADS=1` (leaves the other CPU to the API and the databases; raise to 2/2 if latency on the server isn't enough). `finnit-ocr-test` with **768 MB** / 128 MB, CPU 0.5, `OCR_THREADS=1` and `OCR_PDF_DPI=150`. With `OCR_MAX_CONCURRENCY=1` memory is bounded to one job at a time. Details in `docs/operations/deployment.md`.

### Phase 1: `ocr` service

- [x] `apps/ocr/`: Python 3.12 + FastAPI + `rapidocr` (ONNX Runtime) + `opencv-python-headless` + `pypdfium2` + `zxing-cpp`. PP-OCRv5 models downloaded into the image (URLs and sha256 pinned in `apps/ocr/models.json`), no downloads at startup.
- [x] Endpoints (contract in `apps/ocr/README.md`):
  - `POST /v1/image`: lines with text, box and confidence, plus the detected QRs.
  - `POST /v1/pdf`: OCR per page.
  - `GET /health`.
- [x] Authentication with a shared token (`OCR_SERVICE_TOKEN`; without it it doesn't start). No public port. File size limit (15 MB) and page limit (`maxPages`, 10 by default).
- [x] `Dockerfile` (`python:3.12-slim` pinned by digest, unprivileged user, healthcheck, one worker). Tested on arm64; the base image and wheels also exist for amd64. `ocr` service in `docker-compose.yml` (port 8090 only on `127.0.0.1`).
- [x] CI: `.github/workflows/deploy-ocr.yml` (pytest inside the image, smoke test, push to GHCR with `sha-xxxxxxx` and `latest`/`testing`, deploy in Dokploy with `DOKPLOY_OCR_APPLICATION_ID`).
- [ ] Dokploy: one `ocr` app per environment, on the project's internal network, with memory and CPU limits. *Documented in `docs/operations/deployment.md` (OCR); creating them on the server is missing.*
- [ ] API: `OcrClient` in `src/modules/ocr/`, with `OCR_SERVICE_URL`, timeout, retries and a typed error when the service is unavailable (in that case it moves on to the AI fallback or the process fails with a clear message).

### Phase 2: statements

- [ ] Registry: if the local parser doesn't balance according to `checkStatement`, try AI (if `statement_parsing` is enabled) and keep the result that balances or, if none does, the one with the smallest difference. Unit tests.
- [ ] Detect scanned PDFs (little text per page) → `OcrClient.pdf` → local parsers. Store the parser as `banamex_v1+ocr` to know which path was used.
- [ ] Show in the review (web and mobile) which path it was extracted by and the balance difference.
- [ ] (When the second bank arrives) Extract text with coordinates and create declarative profiles per bank. Migrate `banamex_v1` to the profile format without changing its output (the current tests must keep passing).

### Phase 3: receipts in the API

- [ ] Migration: `receipt_imports` table (user, suggested account, `file_key`, status, extracted fields, confidence, path used, `transaction_id` on confirming), with its rollback script in `packages/database/scripts/rollbacks/`, wrapped in `BEGIN; … COMMIT;`.
- [ ] Migration: `merchant_tax_ids` table (RFC → name → suggested category, per user and global).
- [ ] New `AiFeatureKey.receipt_parsing` (disabled by default) in the admin panel's AI feature settings.
- [ ] `src/modules/receipts/` module:
  - `POST /receipts`: multipart; JPEG, PNG, WEBP or HEIC validated with `detectFileType`, max 10 MB, deduplicated by hash. Stored in S3 under `users/<userId>/receipts/<id>.<ext>`.
  - Asynchronous processing, like statements: QR → OCR → rules → AI fallback.
  - GraphQL: `receiptImport` and `receiptImports` (cursor pagination), `updateReceiptImport`, `confirmReceiptImport` (creates the transaction or attaches the photo to an existing movement), `discardReceiptImport`.
  - `GET /receipts/:id/file`, which checks the owner in the database, like `sendFile`.
- [ ] Extraction rules (`receipt-rules.ts`) with unit tests on the OCR texts of the phase 0 set (anonymized).
- [ ] CFDI QR parser (`re`, `rr`, `tt`, `id`, `fe`) with tests.
- [ ] Look for existing movements on confirming (amount and date ±3 days on the same account), so nothing is duplicated.
- [ ] Update `docs/product/features.md`, `docs/product/prd.md`, `schema.gql` and the Postman collection.

### Phase 4: clients

- [ ] Web: upload the photo (drag or pick a file), processing status and a review screen with the image beside it.
- [ ] Mobile: capture with `expo-image-picker` (camera or gallery), compress the image before uploading, and the same review screen. Requires connecting mobile to the real API.
- [ ] List of receipts pending review.

### Phase 5 (optional): OCR on the phone

- [ ] Evaluate `expo-mlkit-ocr` (ML Kit v2) in a dev build with SDK 56, to get an instant offline preview. The device's text is sent along with the photo and the server stays the source of truth.

## Risks

- **Memory on the CAX11:** the server is shared. It has to be measured in phase 0 and limits set in Dokploy. If it's not enough, the `ocr` service can move to another server without changing the API (only `OCR_SERVICE_URL` changes).
- **Photo quality:** faded thermal paper, wrinkles and bad light. The app must guide the capture (framing, light) and the user always confirms.
- **Privacy:** receipt photos can include the card's last digits and the user's RFC. They're stored in the private bucket like the rest of the files, and only text is sent to AI, only if the feature is enabled.
- **Duplicates:** an expense can arrive by receipt, by Syncfy and by statement. The search on confirming and the existing reconciliation must cover the three paths.

## Sources

- [Receipt OCR benchmark (2026)](https://imagetotable.ai/references/receipt-ocr-benchmark-results) and [Tesseract vs PaddleOCR on receipts](https://imagetotable.ai/references/tesseract-vs-paddleocr-receipt-benchmark). Published by a vendor; only English and Indonesian receipts.
- [Multilingual PP-OCRv5 (PaddleOCR)](https://www.paddleocr.ai/latest/en/version3.x/algorithm/PP-OCRv5/PP-OCRv5_multi_languages.html) · [paddleocr on PyPI](https://pypi.org/project/paddleocr/)
- [RapidOCRSharpOnnx (CPU timing comparison)](https://www.nuget.org/packages/rapidocrsharponnx) · [OnnxOCR (ARM and x86)](https://github.com/elecmonkey/OnnxOCR) · [PP-OCRv5 models in ONNX](https://interfaze.ai/models/monktpaddleocr-onnx)
- [Best OCR models: accuracy, speed and cost](https://reducto.ai/guides/best-ocr-models-accuracy-speed-cost) · [Open source OCR for invoices](https://invoicedataextraction.com/blog/open-source-ocr-invoice-extraction)
- [expo-mlkit-ocr](https://awesome.ecosyste.ms/projects/github.com%2Frbayuokt%2Fexpo-mlkit-ocr) · [@bear-block/vision-camera-ocr](https://www.jsdelivr.com/package/npm/@bear-block/vision-camera-ocr) · [natscan](https://cdn.jsdelivr.net/npm/natscan@1.1.2/README.md)
- [Statement parsers with pdfplumber and Camelot](https://awesome.ecosyste.ms/projects/github.com%2Fibnu-umer%2Ffinance-parser) · [HDFC statement parser](https://dev.to/vishwaraja_pathivishwa/building-a-pdf-parser-for-hdfc-bank-statements-from-165-pages-to-csv-in-minutes-34c6)
- [QR code on printed CFDIs](https://contadormx.com/que-es-el-codigo-de-barras-bidimensional-en-los-cfdi-impresos-y-donde-se-generan/) · [QR code for CFDI (CryptoSys)](https://cryptosys.net/firmasat/qrcode-for-cfdi.html)
- [Banamex CFDI](https://www.banamex.com/cfdi/index.html) · [BancaNet: statements and movements](https://www.banamex.com/resources/bancanets/bne/esp/contenedor/Estados-de-cuenta-y-Movimientos.htm)
