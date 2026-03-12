const express = require('express');
const path = require('path');
const fs = require('fs');
const fsPromises = require('fs/promises');
const cors = require('cors');
require('dotenv').config();

const OpenAI = require('openai');

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

const DATA_FILE = path.join(__dirname, 'cards.json');
const PUBLIC_DIR = path.join(__dirname, 'public');
const BLOB_PREFIX = 'cards/';
const USE_BLOB_STORAGE = Boolean(process.env.BLOB_READ_WRITE_TOKEN);

const openai = process.env.OPENAI_API_KEY
    ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
    : null;

const NON_VISUAL_WORDS = new Set([
    'a', 'about', 'above', 'across', 'after', 'again', 'against', 'all', 'almost', 'along',
    'already', 'also', 'although', 'always', 'am', 'among', 'an', 'and', 'another', 'any',
    'anyone', 'anything', 'are', 'around', 'as', 'at', 'be', 'because', 'been', 'before',
    'being', 'below', 'between', 'both', 'but', 'by', 'can', 'could', 'did', 'do', 'does',
    'doing', 'done', 'down', 'during', 'each', 'either', 'enough', 'especially', 'ever',
    'every', 'everyone', 'everything', 'few', 'for', 'from', 'further', 'get', 'gets',
    'getting', 'got', 'had', 'has', 'have', 'having', 'he', 'her', 'here', 'hers',
    'herself', 'him', 'himself', 'his', 'how', 'however', 'i', 'if', 'in', 'into', 'is',
    'it', 'its', 'itself', 'just', 'least', 'less', 'let', 'like', 'likely', 'may', 'me',
    'might', 'more', 'most', 'much', 'must', 'my', 'myself', 'near', 'need', 'neither',
    'never', 'no', 'nor', 'not', 'nothing', 'now', 'of', 'off', 'often', 'on', 'once',
    'one', 'only', 'or', 'other', 'our', 'ours', 'ourselves', 'out', 'over', 'own',
    'perhaps', 'quite', 'rather', 'really', 'same', 'she', 'should', 'since', 'so', 'some',
    'someone', 'something', 'sometimes', 'still', 'such', 'than', 'that', 'the', 'their',
    'theirs', 'them', 'themselves', 'then', 'there', 'these', 'they', 'this', 'those',
    'though', 'through', 'thus', 'to', 'too', 'under', 'until', 'up', 'us', 'use', 'very',
    'want', 'was', 'we', 'well', 'were', 'what', 'when', 'where', 'which', 'while', 'who',
    'whom', 'why', 'will', 'with', 'within', 'without', 'would', 'you', 'your', 'yours',
    'yourself', 'yourselves'
]);

function getUnitNumberByIndex(index) {
    return Math.floor(index / 10) + 1;
}

function getUnitName(unitNumber) {
    return `Unit ${String(unitNumber).padStart(3, '0')}`;
}

function isVisualWord(word) {
    const normalized = String(word || '').trim().toLowerCase();
    return normalized.length > 2 && !NON_VISUAL_WORDS.has(normalized);
}

function buildExample(front, back) {
    const templates = [
        `I remember that "${front}" means "${back}".`,
        `The word "${front}" can be translated as "${back}".`,
        `When I study English, "${front}" means "${back}".`
    ];
    return templates[String(front || '').length % templates.length];
}

function buildImageUrl(query) {
    const text = String(query || '').trim();
    if (!text) return '';
    return `https://loremflickr.com/800/600/${encodeURIComponent(text)}`;
}

function withCardDefaults(card, index) {
    const unit = card.unit || getUnitNumberByIndex(index);
    const front = String(card.front || '').trim();
    const back = String(card.back || '').trim();
    const showImage = typeof card.show_image === 'boolean'
        ? card.show_image
        : isVisualWord(front);
    const imageHint = String(card.image_hint || (showImage ? front : '')).trim();
    const image = String(card.image || '').trim();

    return {
        ...card,
        unit,
        unit_name: card.unit_name || getUnitName(unit),
        front,
        back,
        image,
        image_hint: imageHint,
        show_image: showImage,
        favorite: Boolean(card.favorite),
        example: String(card.example || buildExample(front, back)).trim()
    };
}

function normalizeCardPayload(payload) {
    const front = String(payload.front || '').trim();
    const back = String(payload.back || '').trim();
    const imageHint = String(payload.image_hint || '').trim();
    const showImage = typeof payload.show_image === 'boolean'
        ? payload.show_image
        : isVisualWord(front);

    if (!front || !back) {
        return null;
    }

    const image = String(payload.image || '').trim();
    const resolvedHint = imageHint || (showImage ? front : '');

    return {
        front,
        back,
        image: image || (showImage ? buildImageUrl(resolvedHint) : ''),
        image_hint: resolvedHint,
        show_image: showImage,
        favorite: Boolean(payload.favorite),
        example: String(payload.example || buildExample(front, back)).trim()
    };
}

function getNextId(cards) {
    return cards.length > 0 ? Math.max(...cards.map(card => Number(card.id) || 0)) + 1 : 1;
}

function extractTimestamp(pathname, fallback) {
    const match = String(pathname || '').match(/cards-(\d+)\.json$/);
    if (match) return Number(match[1]);
    return Number(new Date(fallback || 0)) || 0;
}

async function readLocalCards() {
    const content = await fsPromises.readFile(DATA_FILE, 'utf8');
    return JSON.parse(content);
}

async function writeLocalCards(cards) {
    await fsPromises.writeFile(DATA_FILE, JSON.stringify(cards, null, 2), 'utf8');
}

async function readBlobCards() {
    const { list, put } = require('@vercel/blob');

    const result = await list({ prefix: BLOB_PREFIX, limit: 200 });
    const blobs = Array.isArray(result.blobs) ? result.blobs : [];

    if (!blobs.length) {
        const seedCards = await readLocalCards();
        const seedPath = `${BLOB_PREFIX}cards-${Date.now()}.json`;
        await put(seedPath, JSON.stringify(seedCards, null, 2), {
            access: 'public',
            addRandomSuffix: false,
            contentType: 'application/json'
        });
        return seedCards;
    }

    blobs.sort((a, b) => extractTimestamp(b.pathname, b.uploadedAt) - extractTimestamp(a.pathname, a.uploadedAt));
    const latest = blobs[0];
    const response = await fetch(latest.url);
    if (!response.ok) {
        throw new Error('Unable to read cards from Blob storage');
    }
    return response.json();
}

async function writeBlobCards(cards) {
    const { put } = require('@vercel/blob');
    const pathname = `${BLOB_PREFIX}cards-${Date.now()}.json`;
    await put(pathname, JSON.stringify(cards, null, 2), {
        access: 'public',
        addRandomSuffix: false,
        contentType: 'application/json'
    });
}

async function readCards() {
    if (USE_BLOB_STORAGE) {
        return readBlobCards();
    }
    return readLocalCards();
}

async function writeCards(cards) {
    if (USE_BLOB_STORAGE) {
        return writeBlobCards(cards);
    }
    return writeLocalCards(cards);
}

function parseGeneratedCards(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return [];

    try {
        return JSON.parse(text);
    } catch {
        const match = text.match(/\[\s*{[\s\S]*}\s*]/);
        if (!match) return [];
        try {
            return JSON.parse(match[0]);
        } catch {
            return [];
        }
    }
}

app.use(express.static(PUBLIC_DIR));

app.get('/api/health', (req, res) => {
    res.json({
        ok: true,
        storage: USE_BLOB_STORAGE ? 'vercel-blob' : 'local-file'
    });
});

app.get('/api/cards', async(req, res) => {
    try {
        const unit = Number(req.query.unit);
        const favoritesOnly = String(req.query.favorites || '').toLowerCase() === 'true';
        let cards = (await readCards()).map(withCardDefaults);

        if (Number.isFinite(unit)) {
            cards = cards.filter(card => Number(card.unit) === unit);
        }

        if (favoritesOnly) {
            cards = cards.filter(card => card.favorite);
        }

        res.json(cards);
    } catch (err) {
        console.error('read cards error', err);
        res.status(500).json({ error: 'Unable to read cards' });
    }
});

app.get('/api/units', async(req, res) => {
    try {
        const cards = (await readCards()).map(withCardDefaults);
        const map = new Map();

        for (const card of cards) {
            const unit = Number(card.unit);
            if (!map.has(unit)) {
                map.set(unit, {
                    unit,
                    unit_name: card.unit_name || getUnitName(unit),
                    count: 0
                });
            }
            map.get(unit).count += 1;
        }

        const summary = Array.from(map.values()).sort((a, b) => a.unit - b.unit);
        res.json(summary);
    } catch (err) {
        console.error('read units error', err);
        res.status(500).json({ error: 'Unable to read units' });
    }
});

app.post('/api/cards', async(req, res) => {
    try {
        const normalized = normalizeCardPayload(req.body || {});
        if (!normalized) {
            return res.status(400).json({ error: 'front and back are required' });
        }

        const cards = (await readCards()).map(withCardDefaults);
        const nextId = getNextId(cards);
        const unit = getUnitNumberByIndex(cards.length);
        const newCard = {
            ...normalized,
            id: nextId,
            unit,
            unit_name: getUnitName(unit)
        };

        cards.push(newCard);
        await writeCards(cards);
        res.status(201).json(cards);
    } catch (err) {
        console.error('create card error', err);
        res.status(500).json({ error: 'Failed to create card' });
    }
});

app.delete('/api/cards/:id', async(req, res) => {
    try {
        const targetId = Number(req.params.id);
        if (!Number.isFinite(targetId)) {
            return res.status(400).json({ error: 'Invalid card id' });
        }

        const cards = await readCards();
        const filtered = cards.filter(card => Number(card.id) !== targetId);

        if (filtered.length === cards.length) {
            return res.status(404).json({ error: 'Card not found' });
        }

        await writeCards(filtered);
        res.json(filtered.map(withCardDefaults));
    } catch (err) {
        console.error('delete card error', err);
        res.status(500).json({ error: 'Failed to delete card' });
    }
});

app.patch('/api/cards/:id/favorite', async(req, res) => {
    try {
        const targetId = Number(req.params.id);
        if (!Number.isFinite(targetId)) {
            return res.status(400).json({ error: 'Invalid card id' });
        }

        const cards = (await readCards()).map(withCardDefaults);
        const card = cards.find(item => Number(item.id) === targetId);

        if (!card) {
            return res.status(404).json({ error: 'Card not found' });
        }

        card.favorite = typeof req.body.favorite === 'boolean' ? req.body.favorite : !card.favorite;
        await writeCards(cards);
        res.json(cards);
    } catch (err) {
        console.error('favorite card error', err);
        res.status(500).json({ error: 'Failed to update favorite' });
    }
});

app.post('/api/generate', async(req, res) => {
    const topic = String(req.body.topic || '').trim();
    const count = Math.min(Math.max(Number(req.body.count) || 5, 1), 20);

    if (!topic) {
        return res.status(400).json({ error: 'topic is required' });
    }

    if (!openai) {
        return res.status(400).json({ error: 'OPENAI_API_KEY is not configured' });
    }

    try {
        const prompt = `Generate exactly ${count} English vocabulary cards about "${topic}".
Return only valid JSON array.
Each item must include:
- front (English word)
- back (Spanish translation, max 5 words)
- image_hint (short visual hint in English)`;

        const completion = await openai.chat.completions.create({
            model: 'gpt-4o-mini',
            messages: [{ role: 'user', content: prompt }],
            temperature: 0.4,
            max_tokens: 900
        });

        const content = completion.choices?.[0]?.message?.content || '';
        const generated = parseGeneratedCards(content)
            .map(item => normalizeCardPayload({
                front: item.front,
                back: item.back,
                image_hint: item.image_hint || item.front,
                show_image: true
            }))
            .filter(Boolean);

        if (!generated.length) {
            return res.status(500).json({ error: 'AI returned invalid data' });
        }

        const existing = (await readCards()).map(withCardDefaults);
        const nextId = getNextId(existing);

        for (let i = 0; i < generated.length; i += 1) {
            const unit = getUnitNumberByIndex(existing.length);
            const item = withCardDefaults({
                ...generated[i],
                id: nextId + i,
                unit,
                unit_name: getUnitName(unit),
                image: buildImageUrl(generated[i].image_hint || generated[i].front)
            }, existing.length);
            existing.push(item);
        }

        await writeCards(existing);
        res.json(existing);
    } catch (err) {
        console.error('generate error', err);
        res.status(500).json({ error: 'Failed to generate cards' });
    }
});

app.post('/api/fetch-images', async(req, res) => {
    try {
        const cards = (await readCards()).map(withCardDefaults);
        let updated = 0;

        for (const card of cards) {
            if (!card.show_image || card.image) continue;
            card.image = buildImageUrl(card.image_hint || card.front);
            if (card.image) updated += 1;
        }

        await writeCards(cards);
        res.json({ updated, total: cards.length });
    } catch (err) {
        console.error('fetch-images error', err);
        res.status(500).json({ error: 'Failed to fetch images' });
    }
});

app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) {
        return next();
    }
    return res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

if (require.main === module) {
    const port = Number(process.env.PORT) || 3001;
    app.listen(port, () => {
        const mode = USE_BLOB_STORAGE ? 'vercel-blob' : 'local-file';
        console.log(`Server running on http://localhost:${port} (storage: ${mode})`);
    });
}

module.exports = app;
