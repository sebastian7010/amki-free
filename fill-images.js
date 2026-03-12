const fs = require('fs');
const path = require('path');

const DATA_FILE = path.join(__dirname, 'cards.json');

async function main() {
    console.log('Leyendo cards.json...');
    const cards = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    console.log(`Total de tarjetas: ${cards.length}\n`);

    // Colores para placeholders
    const colors = ['FF6B6B', '4ECDC4', '45B7D1', 'F7B731', '5F27CD', '00D2D3', 'FF9FF3', 'FFA502', '6C5CE7', 'A29BFE'];

    for (let i = 0; i < cards.length; i++) {
        const card = cards[i];

        // URL de imagen placeholder - genera una imagen con color basado en el índice
        const bgColor = colors[i % colors.length];
        const word = encodeURIComponent(card.front);

        // Usar placeholder que genera imágenes dinámicamente
        card.image = `https://via.placeholder.com/800x600/${bgColor}/FFFFFF?text=${word}`;

        console.log(`[${i + 1}] ✓ ${card.front}`);
    }

    console.log('\nGuardando cards.json...');
    fs.writeFileSync(DATA_FILE, JSON.stringify(cards, null, 2));

    console.log(`\n✓ Completado: ${cards.length}/${cards.length} tarjetas con imagen`);
    console.log('\nNota: Se usaron URLs placeholder. Las imágenes se generan dinámicamente.');
}

main().catch(err => console.error('Error fatal:', err));