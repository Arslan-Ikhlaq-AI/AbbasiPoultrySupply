/**
 * The logo's shapes, the same as on the website (resources/js/site/logo.ts there).
 * The browser tab icon is a copy without the lines, in public/favicon.svg, and
 * the other icons, the mobile app's included, are made from that.
 */
export const logoBox = { x: -46.1, y: -3, width: 172.6, height: 150 };

export const logoShapes: {
    part: 'pin' | 'bird' | 'flame' | 'gold';
    d: string;
}[] = [
    {
        part: 'pin',
        d: 'M61.76 -2.94C98.04 -2.94 126.47 25.49 126.47 60.78C126.47 94.12 98.04 118.63 69.61 143.14Q61.76 150 53.92 143.14C25.49 118.63 -2.94 94.12 -2.94 60.78C-2.94 25.49 25.49 -2.94 61.76 -2.94Z',
    },
    {
        // The last circle is the eye. It is a hole, so it takes the colour of the pin.
        part: 'bird',
        d: 'M81 25C92 25 99 32 99.5 42C100 50 103 55 104 64C107 90 87 109 60 109C29 109 8 86 6 48C18 77 48 88 61 71C68 61 63.5 49 65 39C66.5 30 73 25 81 25ZM89.6 40A3.6 3.6 0 1 0 82.4 40A3.6 3.6 0 1 0 89.6 40Z',
    },
    {
        part: 'gold',
        d: 'M11 25C13 52 27 69 48 73.5C53 72 56.5 69 58.5 64.5C37 60 19 46 11 25Z',
    },
    {
        part: 'flame',
        d: 'M27 8C27 33 39 51 60.5 59.5C62 55.5 62 51 61.5 46.5C45 40 33 27 27 8Z',
    },
    {
        part: 'flame',
        d: 'M68.5 22.5C63.5 15 69 8.5 75.5 11.5C76 3 87.5 2.5 89 11C95.5 8 101 15 96.5 23C88 17 77 17 68.5 22.5Z',
    },
    { part: 'gold', d: 'M102.5 36.5L116 43.5C113.5 47 108 48.5 103.2 47.5Z' },
    {
        part: 'flame',
        d: 'M-32.35 42.16h17.65a3.92 3.92 0 0 1 0 7.84h-17.65a3.92 3.92 0 0 1 0 -7.84Z',
    },
    {
        part: 'gold',
        d: 'M-42.16 59.8h25.49a3.92 3.92 0 0 1 0 7.84h-25.49a3.92 3.92 0 0 1 0 -7.84Z',
    },
    {
        part: 'flame',
        d: 'M-27.45 77.45h13.73a3.92 3.92 0 0 1 0 7.84h-13.73a3.92 3.92 0 0 1 0 -7.84Z',
    },
];
