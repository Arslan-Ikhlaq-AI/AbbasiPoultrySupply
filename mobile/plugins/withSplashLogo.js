const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

/**
 * Puts the logo on the screen Android shows while the app starts. Without this
 * it is the placeholder that comes with Expo.
 */
module.exports = function withSplashLogo(config, { image }) {
    return withDangerousMod(config, [
        'android',
        (config) => {
            const { projectRoot, platformProjectRoot } = config.modRequest;
            const res = path.join(platformProjectRoot, 'app/src/main/res');

            // One large picture: Android scales it down for the other screens.
            for (const density of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi']) {
                fs.rmSync(path.join(res, `drawable-${density}/splashscreen_logo.png`), { force: true });
            }

            const folder = path.join(res, 'drawable-xxxhdpi');
            fs.mkdirSync(folder, { recursive: true });
            fs.copyFileSync(path.join(projectRoot, image), path.join(folder, 'splashscreen_logo.png'));

            return config;
        },
    ]);
};
