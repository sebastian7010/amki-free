# amki-free

Flashcards app to practice English every day with:
- Study mode (flashcards + multiple choice)
- Favorites
- Manual card creation
- AI card generation
- Concept matching game

## Stack

- Frontend: static files in `public/`
- Backend: Express (`server.js`)
- AI: OpenAI (`/api/generate`)
- Persistence:
  - Local dev: `cards.json`
  - Vercel production: Vercel Blob (`BLOB_READ_WRITE_TOKEN`)

## Run locally

1. Install dependencies:
   ```bash
   npm install
   ```
2. Create `.env` from `.env.example` and set your keys.
3. Start server:
   ```bash
   npm run dev
   ```
4. Open:
   ```text
   http://localhost:3001
   ```

## Required environment variables

- `OPENAI_API_KEY`: required for AI card generation.
- `BLOB_READ_WRITE_TOKEN`: required in Vercel to keep cards/favorites after deploy.

If `BLOB_READ_WRITE_TOKEN` is missing, the app uses local file storage only.

## Deploy to Vercel

1. Push this repo to GitHub.
2. In Vercel, import the GitHub repo.
3. Add project environment variables:
   - `OPENAI_API_KEY`
   - `BLOB_READ_WRITE_TOKEN`
4. Deploy.

## API routes

- `GET /api/health`
- `GET /api/cards`
- `GET /api/units`
- `POST /api/cards`
- `DELETE /api/cards/:id`
- `PATCH /api/cards/:id/favorite`
- `POST /api/generate`
- `POST /api/fetch-images`
