# Pixora brand assets

This folder is `assets/brand/`.

The owner chose this mark, "XO", on 24 December 2026 (VIS-380): an X whose centre is
an O, the two letters in the middle of piXOra. The layout follows `assets/brand`
in visomi-stack.

| Asset                               | Use                                                          |
| ----------------------------------- | ------------------------------------------------------------ |
| `isotype.svg`, `isotype-dark.svg`   | Compact headers, previews and avatars                        |
| `logotype.svg`, `logotype-dark.svg` | Horizontal mark: isotype and name                            |
| `wordmark.svg`                      | Name alone                                                   |
| `favicon.svg`, `favicon-dark.svg`   | Browser icon for light and dark browser chrome               |
| `favicon.ico`                       | Fallback with 16, 32 and 48 px                               |
| `apple-touch-icon.png`              | iOS home screen, 180 px, opaque                              |
| `icon-192.png`, `icon-512.png`      | Web app manifest, purpose `any`                              |
| `icon-maskable-512.png`             | Web app manifest, purpose `maskable`                         |
| `pixora-loader.svg`                 | Editable CSS animation, 1.6 s loop                           |
| `pixora-loader-smil.svg`            | Runtime version without styles or scripts, for use as a mask |

Use the black files on light surfaces and the white `-dark` files on dark ones. The PNG
and ICO icons carry their own ground, #071220, the site's night colour.

Minimum sizes: isotype 24 px and logotype 96 px wide. Below 24 px use the favicon files.
Every path is an outline, so no font is needed.

The favicon is its own drawing: wider gaps, thicker strokes and a ring that sits on
the 16 px grid. Do not replace it with a scaled isotype.

With reduced motion, `pixora-loader.svg` shows the complete mark by itself. SMIL
cannot do that, so swap `pixora-loader-smil.svg` for `isotype.svg`, as Stack does.

The lettering is outlined from Unbounded Bold (SIL Open Font License 1.1).

## How the apps use these files

This folder is the only copy in the repository. Change a file here and the apps pick it up on their next build.

- The site and the docs import the file URLs in Astro. Each app serves its own web manifest.
- Lantern Harbor emits its files to `brand/` with a small Vite plugin, `apps/web/lantern-harbor/tools/brand-files.mts`. Stable names let its static 404 page and web manifest link them.
- Favicon links use `prefers-color-scheme` to choose the black or the white SVG without JavaScript.
- The site header uses the logotype, or the isotype on screens narrower than 430 px. The docs use the black logotype and invert it in the dark theme.
- The repository README picks a logotype for the reader's color scheme. The library README, which npm also shows, links both files on GitHub because the package does not include them.
- `loader.css` paints `pixora-loader-smil.svg` as a mask in the text color, and `isotype.svg` with reduced motion. The mark appears after 300 ms and then stays for at least 400 ms. Lantern Harbor, the docs demos, and the development loading page use it. Give it `aria-hidden="true"` and put the loading message in a live region next to it.
- `social-en.jpg` and `social-es.jpg` in `apps/web/site/public/art/` include the white logotype. Update them when the logotype changes.

Nx tracks this folder for the web projects, and Railway watches it for deployments.
