import type { SVGAttributes } from 'react';
import { logoBox, logoShapes } from '@/lib/logo';

const fills = {
    pin: 'currentColor',
    bird: 'var(--logo-bird, #fff)',
    flame: 'var(--color-brand-orange)',
    gold: 'var(--color-brand-gold)',
};

/** The rooster in its pin. The pin takes the text colour, and --logo-bird can change the rooster from white. */
export default function AppLogoIcon(props: SVGAttributes<SVGElement>) {
    return (
        <svg
            viewBox={`${logoBox.x} ${logoBox.y} ${logoBox.width} ${logoBox.height}`}
            aria-hidden="true"
            {...props}
        >
            {logoShapes.map((shape) => (
                <path
                    key={shape.d}
                    d={shape.d}
                    fill={fills[shape.part]}
                    fillRule="evenodd"
                />
            ))}
        </svg>
    );
}
