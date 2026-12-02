import { toRaw } from 'vue';

// Stable :key for editable v-for rows. Keying rows by index makes Vue reuse
// the wrong component when a row is removed: e.g. deleting Order 1 made the
// next order keep Order 1's vendor/destination, because AsyncSelect reads its
// initial label only once. This gives every row object its own lasting key.
const keys = new WeakMap();
let next = 0;

export function rowKey(row) {
    if (row === null || typeof row !== 'object') {
        return row;
    }

    const raw = toRaw(row);

    if (!keys.has(raw)) {
        next += 1;
        keys.set(raw, `row-${next}`);
    }

    return keys.get(raw);
}
