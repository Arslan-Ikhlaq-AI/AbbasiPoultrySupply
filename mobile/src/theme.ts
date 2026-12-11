import type { PoultryType } from './types';

/* The same brand colours as the web app (resources/css/app.css). */
export const colors = {
    navy: '#0f2a5f',
    orange: '#f67412',
    gold: '#f5b014',
    background: '#f4f6fa',
    card: '#ffffff',
    border: '#dfe4ee',
    text: '#0b1530',
    muted: '#5b6780',
    good: '#087f1b',
    goodSoft: '#e2f5e5',
    bad: '#b42318',
    badSoft: '#fdecea',
    white: '#ffffff',
};

export const typeColors: Record<PoultryType, { text: string; soft: string }> = {
    broiler: { text: '#b84f00', soft: '#fdeadd' },
    breeder: { text: '#047857', soft: '#dcf3ea' },
    layer: { text: '#2a56b8', soft: '#e3eafa' },
};

/** Colours for a type, falling back to neutral ones for a type this build does not know. */
export function typeColor(type: string): { text: string; soft: string } {
    return typeColors[type as PoultryType] ?? { text: '#475467', soft: '#eef0f3' };
}
