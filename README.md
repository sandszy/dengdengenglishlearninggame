# Cambridge YLE Bus Adventure

Cambridge YLE themed bus spelling game for children.

## What It Does
- Each Cambridge YLE stage (`Starters`, `Movers`, `Flyers`) contains a sequence of graded words.
- Every word has a picture-style clue, a hint, and random top/bottom branch roads for correct and wrong letters.
- Scores accumulate across all words in the stage.
- Lives carry across the stage run.
- Clearing one word automatically moves to the next word.
- Stage progress and best scores are persisted locally in `backend/data/progress.json`.

## Structure
- `backend`: Go API for YLE stages, word checking, and local progress persistence
- `frontend`: React UI for the bus route game
- `scripts/dev.sh`: starts backend and frontend together

## Run

Install frontend dependencies once:

```bash
cd frontend
npm install
```

Start both services:

```bash
make dev
```

Or run separately:

```bash
cd backend
GOCACHE=../.cache/go-build go run .
```

```bash
cd frontend
npm run dev -- --host 127.0.0.1
```

## Test

```bash
cd backend
GOCACHE=../.cache/go-build go test ./...
```

```bash
cd frontend
npm test
npm run build
```
