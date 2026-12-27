# Artwork

Everything here is generated. You need ImageMagick, and Playwright's headless Chromium or Chrome.

```sh
npm run artwork    # the logo, icons, scene and social card
npm run startup    # launch images, which need Pillow
```

- **`brand/draw.js`** has what the pictures share: the lettering, the googly eyes, the little pub sign with the tagline, and this game's own pieces at the end. The first part is the same in all of the Dog & Duffer games.
- **The logo** (`public/assets/ui/logo.webp`) comes from `brand/logo.html`. Its cream edge keeps it readable on anything.
- **Icons** (`public/assets/ui/`) come from `brand/icon.html`. They are square and full-bleed, because iOS and Android cut their own corners.
- **The scene** (`brand/scene.html`) is a drawing, until the game can pose for its own picture. `brand/artwork.webp` is the scene alone, for games.trovster.com, and the social card (`public/assets/img/og-image.jpg`) has the logo over it.
- **Launch images** (`public/assets/startup/`) aren't committed: the workflow makes them before each build. The matching `<link>` tags are in `index.html`, so add new devices to both.
- **The textures** (`public/assets/textures/`) are Puck Around's, copied.

The page background, `#splash`, the launch images, the manifest and `theme-color` all use #161c30, and the logo is the same size in each. If you change one, change them all.
