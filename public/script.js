let cards = [];
let units = [];
let activeView = 'cards';
let selectedUnit = 1;
let selectedConceptUnit = 1;
let favoritesOnly = false;
let conceptFavoritesOnly = false;
let studyMode = 'flashcard';
let studyIndex = 0;
let flashcardFlipped = false;
let exampleVisible = false;
let ttsVoice = null;
let combineCards = [];
let combineSelection = { image: null, word: null, definition: null };
let combineMatched = new Set();

const preferredVoices = [
    'Google US English',
    'Microsoft Zira',
    'Microsoft David',
    'Alex',
    'Samantha',
    'Daniel',
    'en-US'
];

function getFallbackPalette(seedText) {
    const palettes = [
        ['#19a06b', '#52c69a'],
        ['#4866e0', '#6f86ff'],
        ['#d06a3f', '#f4a261'],
        ['#6a4ccf', '#9d7bf7'],
        ['#2387a0', '#58b7cf']
    ];
    const seed = String(seedText || '');
    const value = seed.split('').reduce((total, char) => total + char.charCodeAt(0), 0);
    return palettes[value % palettes.length];
}

function buildFallbackImage(word) {
    const [start, end] = getFallbackPalette(word);
    const safeWord = String(word || '').replace(/[&<>"']/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[char]));

    const svg = `
        <svg xmlns="http://www.w3.org/2000/svg" width="800" height="520" viewBox="0 0 800 520">
            <defs>
                <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stop-color="${start}" />
                    <stop offset="100%" stop-color="${end}" />
                </linearGradient>
            </defs>
            <rect width="800" height="520" fill="url(#bg)" rx="28" />
            <circle cx="120" cy="100" r="56" fill="rgba(255,255,255,0.15)" />
            <circle cx="690" cy="420" r="80" fill="rgba(255,255,255,0.12)" />
            <text x="400" y="265" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif"
                font-size="68" font-weight="700" fill="#ffffff">${safeWord}</text>
        </svg>
    `;

    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function buildConceptImageUrl(card) {
    if (!card || !card.show_image) return '';

    const query = String(card.image_hint || card.front || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    if (!query) return '';
    return `https://loremflickr.com/800/600/${encodeURIComponent(query)}`;
}

function setCardImage(imageEl, card) {
    const fallback = buildFallbackImage(card.front);
    const concept = buildConceptImageUrl(card);
    const hasSavedImage = Boolean(card.image);
    const source = hasSavedImage ? card.image : (concept || fallback);

    imageEl.referrerPolicy = 'no-referrer';
    imageEl.onerror = () => {
        if (concept && imageEl.src !== concept) {
            imageEl.src = concept;
            return;
        }
        imageEl.onerror = null;
        imageEl.src = fallback;
    };
    imageEl.src = source;
}

function setStatus(id, message, type = '') {
    const element = document.getElementById(id);
    if (!element) return;

    element.textContent = message || '';
    element.className = 'status-text';
    if (type === 'good') element.classList.add('status-good');
    if (type === 'bad') element.classList.add('status-bad');
}

function shuffle(items) {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}

function setActiveView(viewName) {
    activeView = viewName;

    document.querySelectorAll('.app-view').forEach(view => {
        view.classList.toggle('active-view', view.dataset.view === viewName);
    });

    document.querySelectorAll('.view-nav-btn').forEach(button => {
        button.classList.toggle('active', button.dataset.targetView === viewName);
    });
}

function getStudyCards() {
    return cards.filter(card => {
        if (Number(card.unit) !== Number(selectedUnit)) return false;
        if (favoritesOnly && !card.favorite) return false;
        return true;
    });
}

function getConceptCards() {
    return cards.filter(card => {
        if (Number(card.unit) !== Number(selectedConceptUnit)) return false;
        if (conceptFavoritesOnly && !card.favorite) return false;
        return true;
    });
}

function getCurrentCard() {
    const studyCards = getStudyCards();
    if (!studyCards.length) return null;
    if (studyIndex >= studyCards.length) studyIndex = 0;
    return studyCards[studyIndex];
}

function renderUnitOptions() {
    const studySelect = document.getElementById('study-unit');
    const conceptSelect = document.getElementById('concept-unit');

    const optionsMarkup = units.map(unit => {
        const label = `${unit.unit_name} (${unit.count})`;
        return `<option value="${unit.unit}">${label}</option>`;
    }).join('');

    studySelect.innerHTML = optionsMarkup;
    conceptSelect.innerHTML = optionsMarkup;

    const availableUnits = units.map(item => Number(item.unit));
    if (!availableUnits.includes(Number(selectedUnit))) {
        selectedUnit = availableUnits[0] || 1;
    }
    if (!availableUnits.includes(Number(selectedConceptUnit))) {
        selectedConceptUnit = availableUnits[0] || 1;
    }

    studySelect.value = String(selectedUnit);
    conceptSelect.value = String(selectedConceptUnit);
}

function updateProgress() {
    const studyCards = getStudyCards();
    const total = studyCards.length;
    const percent = total ? Math.round(((studyIndex + 1) / total) * 100) : 0;

    document.getElementById('progress-fill').style.width = `${percent}%`;
    document.getElementById('progress-pill').textContent = `${percent}%`;
    document.getElementById('learn-percent').textContent = `${percent}%`;
    document.getElementById('learn-counter').textContent = total ? String(studyIndex + 1) : '0';
}

function showEmptyStudy(message) {
    document.getElementById('flashcard-text').textContent = message;
    document.getElementById('flashcard-image-wrap').classList.remove('is-visible');
    document.getElementById('flashcard-image').removeAttribute('src');
    document.getElementById('example-box').classList.add('hidden-box');
    document.getElementById('example-box').textContent = '';
    document.getElementById('learn-prompt').textContent = message;
    document.getElementById('learn-options').innerHTML = '<div class="empty-state">No hay cards en este filtro.</div>';
    updateProgress();
}

function renderFlashcard() {
    const card = getCurrentCard();
    if (!card) {
        showEmptyStudy('No hay cards en esta unidad.');
        document.getElementById('favorite-btn').textContent = '☆';
        return;
    }

    const imageWrap = document.getElementById('flashcard-image-wrap');
    const imageEl = document.getElementById('flashcard-image');
    const textEl = document.getElementById('flashcard-text');
    const exampleBox = document.getElementById('example-box');
    const favoriteBtn = document.getElementById('favorite-btn');
    const showImage = Boolean(card.show_image);

    flashcardFlipped = false;
    exampleVisible = false;

    if (showImage) {
        imageWrap.classList.add('is-visible');
        setCardImage(imageEl, card);
    } else {
        imageWrap.classList.remove('is-visible');
        imageEl.removeAttribute('src');
    }

    textEl.textContent = card.front;
    exampleBox.classList.add('hidden-box');
    exampleBox.textContent = card.example || '';
    favoriteBtn.textContent = card.favorite ? '★' : '☆';
    favoriteBtn.classList.toggle('is-favorite', card.favorite);

    setStatus('cards-status', `Unidad ${card.unit_name} · ${studyIndex + 1} de ${getStudyCards().length}`);
    updateProgress();
}

function renderLearn() {
    const card = getCurrentCard();
    const optionsWrap = document.getElementById('learn-options');

    if (!card) {
        showEmptyStudy('No hay cards en esta unidad.');
        setStatus('learn-feedback', '');
        return;
    }

    document.getElementById('learn-prompt').textContent = card.front;
    optionsWrap.innerHTML = '';
    setStatus('learn-feedback', '');

    const pool = getStudyCards().filter(item => item.id !== card.id);
    const wrongAnswers = shuffle(pool).slice(0, 3).map(item => item.back);
    const options = shuffle([card.back, ...wrongAnswers]);

    while (options.length < 4) {
        options.push(card.back);
    }

    options.forEach(option => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'answer-btn';
        button.textContent = option;
        button.addEventListener('click', () => handleLearnAnswer(button, option === card.back, card.back));
        optionsWrap.appendChild(button);
    });

    updateProgress();
}

function renderStudy() {
    const isFlashcard = studyMode === 'flashcard';
    document.getElementById('flashcard-mode').classList.toggle('active-mode', isFlashcard);
    document.getElementById('learn-mode').classList.toggle('active-mode', !isFlashcard);

    if (isFlashcard) {
        renderFlashcard();
    } else {
        renderLearn();
    }
}

function renderCombineColumn(containerId, items, kind) {
    const container = document.getElementById(containerId);
    container.innerHTML = '';

    if (!items.length) {
        container.innerHTML = '<div class="empty-state">No hay suficientes cards.</div>';
        return;
    }

    items.forEach(card => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'combine-item';
        button.dataset.cardId = String(card.id);
        button.dataset.kind = kind;

        if (kind === 'image') {
            if (card.show_image) {
                const image = document.createElement('img');
                image.alt = card.front;
                setCardImage(image, card);
                button.appendChild(image);
            }
            const label = document.createElement('div');
            label.textContent = card.front;
            button.appendChild(label);
        } else if (kind === 'word') {
            button.textContent = card.front;
        } else {
            button.textContent = card.back;
        }

        button.addEventListener('click', () => handleCombinePick(kind, card.id));
        container.appendChild(button);
    });

    paintCombineSelection();
}

function renderCombine() {
    const available = getConceptCards();
    const visualCards = available.filter(card => card.show_image);
    const baseCards = visualCards.length >= 4 ? visualCards : available;

    if (baseCards.length < 3) {
        combineCards = [];
        combineSelection = { image: null, word: null, definition: null };
        combineMatched = new Set();
        renderCombineColumn('combine-images', [], 'image');
        renderCombineColumn('combine-words', [], 'word');
        renderCombineColumn('combine-definitions', [], 'definition');
        setStatus('combine-status', 'Necesitas al menos 3 cards en esta unidad.', 'bad');
        return;
    }

    combineCards = shuffle(baseCards).slice(0, Math.min(4, baseCards.length));
    combineSelection = { image: null, word: null, definition: null };
    combineMatched = new Set();

    renderCombineColumn('combine-images', shuffle(combineCards), 'image');
    renderCombineColumn('combine-words', shuffle(combineCards), 'word');
    renderCombineColumn('combine-definitions', shuffle(combineCards), 'definition');
    setStatus('combine-status', 'Selecciona una imagen, una palabra y una traducción.');
}

function paintCombineSelection() {
    document.querySelectorAll('.combine-item').forEach(item => {
        const cardId = Number(item.dataset.cardId);
        const kind = item.dataset.kind;

        item.classList.toggle('selected', combineSelection[kind] === cardId);
        item.classList.toggle('correct', combineMatched.has(cardId));
    });
}

function resetCombineSelection() {
    combineSelection = { image: null, word: null, definition: null };
    paintCombineSelection();
}

function handleCombinePick(kind, cardId) {
    if (combineMatched.has(cardId)) return;

    combineSelection[kind] = combineSelection[kind] === cardId ? null : cardId;
    paintCombineSelection();

    const { image, word, definition } = combineSelection;
    if (!image || !word || !definition) return;

    if (image === word && word === definition) {
        combineMatched.add(image);
        setStatus('combine-status', 'Correcto.', 'good');
        resetCombineSelection();
        paintCombineSelection();

        if (combineMatched.size === combineCards.length) {
            setStatus('combine-status', 'Bloque completado. Carga una nueva ronda.', 'good');
        }
        return;
    }

    document.querySelectorAll('.combine-item').forEach(item => {
        const cardIdFromDom = Number(item.dataset.cardId);
        const kindFromDom = item.dataset.kind;
        const isPicked = combineSelection[kindFromDom] === cardIdFromDom;
        if (isPicked) {
            item.classList.add('wrong');
        }
    });

    setStatus('combine-status', 'Esa combinación no coincide.', 'bad');
    setTimeout(() => {
        document.querySelectorAll('.combine-item.wrong').forEach(item => item.classList.remove('wrong'));
        resetCombineSelection();
    }, 600);
}

function chooseBestVoice() {
    if (!('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    if (!voices.length) return null;

    for (const preferred of preferredVoices) {
        const found = voices.find(voice => voice.name && voice.name.toLowerCase().includes(preferred.toLowerCase()));
        if (found) return found;
    }

    return voices.find(voice => voice.lang && voice.lang.startsWith('en')) || voices[0];
}

function speakWord(text) {
    if (!text || !('speechSynthesis' in window)) return;

    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'en-US';
    utter.voice = ttsVoice || chooseBestVoice();
    utter.rate = 0.92;
    utter.pitch = 1;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utter);
}

async function refreshData(preferredCardId = null) {
    const [cardsRes, unitsRes] = await Promise.all([
        fetch('/api/cards'),
        fetch('/api/units')
    ]);

    if (!cardsRes.ok || !unitsRes.ok) {
        throw new Error('No se pudo cargar la información.');
    }

    cards = await cardsRes.json();
    units = await unitsRes.json();

    renderUnitOptions();

    const studyCards = getStudyCards();
    if (!studyCards.length) {
        studyIndex = 0;
    } else if (preferredCardId) {
        const nextIndex = studyCards.findIndex(card => Number(card.id) === Number(preferredCardId));
        studyIndex = nextIndex >= 0 ? nextIndex : Math.min(studyIndex, studyCards.length - 1);
    } else {
        studyIndex = Math.min(studyIndex, studyCards.length - 1);
    }

    renderStudy();
    renderCombine();
}

async function loadInitialData() {
    try {
        await refreshData();
        setStatus('cards-status', '');
    } catch (err) {
        console.error(err);
        setStatus('cards-status', err.message, 'bad');
        setStatus('combine-status', err.message, 'bad');
        setStatus('admin-status', err.message, 'bad');
        setStatus('ai-status', err.message, 'bad');
    }
}

function goToNextCard() {
    const studyCards = getStudyCards();
    if (!studyCards.length) return;

    studyIndex = (studyIndex + 1) % studyCards.length;
    renderStudy();
}

function handleFlipCard() {
    const card = getCurrentCard();
    if (!card) return;

    flashcardFlipped = !flashcardFlipped;
    document.getElementById('flashcard-text').textContent = flashcardFlipped ? card.back : card.front;
    document.getElementById('flip-card-btn').textContent = flashcardFlipped ? 'Ver inglés' : 'Voltear';
}

function handleToggleExample() {
    const card = getCurrentCard();
    if (!card) return;

    exampleVisible = !exampleVisible;
    const box = document.getElementById('example-box');
    box.textContent = card.example || '';
    box.classList.toggle('hidden-box', !exampleVisible);
}

async function toggleFavorite() {
    const card = getCurrentCard();
    if (!card) return;

    try {
        const res = await fetch(`/api/cards/${card.id}/favorite`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                favorite: !card.favorite
            })
        });

        if (!res.ok) {
            throw new Error('No se pudo actualizar favorito.');
        }

        cards = await res.json();
        renderStudy();
        renderCombine();
    } catch (err) {
        console.error(err);
        setStatus('cards-status', err.message, 'bad');
    }
}

function handleLearnAnswer(button, isCorrect, correctAnswer) {
    const buttons = Array.from(document.querySelectorAll('.answer-btn'));
    buttons.forEach(item => {
        item.disabled = true;
        if (item.textContent === correctAnswer) {
            item.classList.add('correct');
        }
    });

    if (isCorrect) {
        button.classList.add('correct');
        setStatus('learn-feedback', 'Correcto.', 'good');
    } else {
        button.classList.add('wrong');
        setStatus('learn-feedback', `Incorrecto. Respuesta: ${correctAnswer}`, 'bad');
    }

    setTimeout(() => {
        goToNextCard();
    }, 850);
}

async function deleteCurrentCard() {
    const card = getCurrentCard();
    if (!card) {
        setStatus('cards-status', 'No hay card para eliminar.', 'bad');
        return;
    }

    try {
        const res = await fetch(`/api/cards/${card.id}`, {
            method: 'DELETE'
        });

        if (!res.ok) {
            const payload = await res.json();
            throw new Error(payload.error || 'No se pudo eliminar.');
        }

        await refreshData();
        setStatus('cards-status', `Card "${card.front}" eliminada.`, 'good');
    } catch (err) {
        console.error(err);
        setStatus('cards-status', err.message, 'bad');
    }
}

async function createCard() {
    const front = document.getElementById('new-front').value.trim();
    const back = document.getElementById('new-back').value.trim();
    const imageHint = document.getElementById('new-image-hint').value.trim();
    const image = document.getElementById('new-image-url').value.trim();

    if (!front || !back) {
        setStatus('admin-status', 'Debes escribir inglés y español.', 'bad');
        return;
    }

    try {
        const res = await fetch('/api/cards', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                front,
                back,
                image,
                image_hint: imageHint
            })
        });

        if (!res.ok) {
            const payload = await res.json();
            throw new Error(payload.error || 'No se pudo crear la card.');
        }

        document.getElementById('new-front').value = '';
        document.getElementById('new-back').value = '';
        document.getElementById('new-image-hint').value = '';
        document.getElementById('new-image-url').value = '';

        await refreshData();
        setStatus('admin-status', `Card "${front}" creada.`, 'good');
        setActiveView('cards');
    } catch (err) {
        console.error(err);
        setStatus('admin-status', err.message, 'bad');
    }
}

async function generateCardsWithAI() {
    const topic = document.getElementById('ai-topic').value.trim();
    const count = Math.min(Math.max(Number.parseInt(document.getElementById('ai-count').value, 10) || 5, 1), 20);

    if (!topic) {
        setStatus('ai-status', 'Debes escribir una categoría.', 'bad');
        return;
    }

    try {
        setStatus('ai-status', 'Generando con IA...');
        const res = await fetch('/api/generate', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ topic, count })
        });

        const payload = await res.json();
        if (!res.ok) {
            throw new Error(payload.error || 'No se pudo generar.');
        }

        await refreshData();
        setStatus('ai-status', `Se generaron ${count} cards para "${topic}".`, 'good');
        setStatus('cards-status', `IA: ${count} cards nuevas en "${topic}".`, 'good');
        setActiveView('cards');
    } catch (err) {
        console.error(err);
        setStatus('ai-status', err.message, 'bad');
    }
}

function bindEvents() {
    document.querySelectorAll('.view-nav-btn').forEach(button => {
        button.addEventListener('click', () => {
            setActiveView(button.dataset.targetView);
        });
    });

    document.getElementById('study-unit').addEventListener('change', event => {
        selectedUnit = Number(event.target.value);
        studyIndex = 0;
        renderStudy();
    });

    document.getElementById('concept-unit').addEventListener('change', event => {
        selectedConceptUnit = Number(event.target.value);
        renderCombine();
    });

    document.getElementById('favorites-only').addEventListener('change', event => {
        favoritesOnly = event.target.checked;
        studyIndex = 0;
        renderStudy();
    });

    document.getElementById('concept-favorites-only').addEventListener('change', event => {
        conceptFavoritesOnly = event.target.checked;
        renderCombine();
    });

    document.getElementById('study-mode').addEventListener('change', event => {
        const value = event.target.value;
        if (value === 'combine') {
            event.target.value = studyMode;
            setActiveView('concepts');
            renderCombine();
            return;
        }

        studyMode = value;
        renderStudy();
    });

    document.getElementById('flip-card-btn').addEventListener('click', handleFlipCard);
    document.getElementById('next-card-btn').addEventListener('click', goToNextCard);
    document.getElementById('show-example-btn').addEventListener('click', handleToggleExample);
    document.getElementById('speak-btn').addEventListener('click', () => {
        const card = getCurrentCard();
        if (card) speakWord(card.front);
    });
    document.getElementById('favorite-btn').addEventListener('click', toggleFavorite);
    document.getElementById('delete-card-btn').addEventListener('click', deleteCurrentCard);
    document.getElementById('create-card-btn').addEventListener('click', createCard);
    document.getElementById('generate-ai-btn').addEventListener('click', generateCardsWithAI);
    document.getElementById('reload-combine-btn').addEventListener('click', renderCombine);

    if ('speechSynthesis' in window) {
        window.speechSynthesis.onvoiceschanged = () => {
            ttsVoice = chooseBestVoice();
        };
        ttsVoice = chooseBestVoice();
    }
}

document.addEventListener('DOMContentLoaded', () => {
    bindEvents();
    setActiveView('cards');
    loadInitialData();
});
