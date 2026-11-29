import type { ImgHTMLAttributes } from 'react';

/** Square brand mark (the rooster from the Abbasi Poultry Supply logo). */
export default function AppLogoIcon({
    alt = '',
    ...props
}: ImgHTMLAttributes<HTMLImageElement>) {
    return <img src="/images/logo-mark.png" alt={alt} {...props} />;
}
