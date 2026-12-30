#!/bin/sh
# Joins the files in src/ into the game, twice:
#   index.html  one file with everything packed inside it (Three.js, fonts, title music). Open it and play
#   web/        the same game in parts, for a web address: a small page with the loader, which then fetches the rest
cd "$(dirname "$0")"
top=$(sed -n 's/^## v\([0-9.]* ([0-9-]*)\).*/\1/p' CHANGELOG.md | head -1); release=${top%% *}; date=${top##*(}; date=${date%)} # the newest version
[ -n "$release" ] && [ -n "$date" ] || { echo "CHANGELOG.md needs a line like: ## v1.2.3 (2026-12-31)"; exit 1; }
font() { printf "        @font-face { font-family: '%s'; font-display: block; font-weight: %s; src: url(data:font/woff2;base64,%s) format('woff2'); }\n" "$1" "$3" "$(base64 < "src/fonts/$2.woff2" | tr -d '\r\n')"; }
(sed '/@FONTS@/,$d' src/head.html
 font 'Metal Mania' metal-mania 400; font 'Special Elite' special-elite 400; font Barlow barlow-500 500; font Barlow barlow-600 600
 sed '1,/@FONTS@/d' src/head.html
 printf '    <script>\n'; cat src/three.min.js; printf '\n    </script>\n    <script>\n'
 printf "        const THEME_MP3 = '"; base64 < src/theme.mp3 | tr -d '\r\n'; printf "';\n        const CAUGHT_MP3 = '"; base64 < src/caught.mp3 | tr -d '\r\n'; printf "';\n        const SHOUT_MP3 = '"; base64 < src/shout.mp3 | tr -d '\r\n'; printf "';\n"
 cat src/[1-7]-*.js | sed 's/^\(.\)/        \1/'; printf '    </script>\n</body>\n</html>\n') | sed "s/@RELEASE@/$release/" > index.html

mkdir -p web/fonts web/icons
sed "s/@RELEASE@/$release/" src/version.html > web/version.html; cp src/robots.txt src/share.jpg web/; sed "s/@DATE@/$date/" src/sitemap.xml > web/sitemap.xml; sed 's|url(fonts/|url(src/fonts/|; s|href="./"|href="index.html"|' web/version.html > version.html # the story
cp src/three.min.js web/three.js
node tools/bake-pipes.mjs --web || exit 1
cat src/[1-7]-*.js > web/game.js
cp src/theme.mp3 src/theme-small.mp3 src/caught.mp3 src/shout.mp3 manifest.webmanifest web/; cp src/fonts/*.woff2 web/fonts/; cp icons/*.png web/icons/
version=$(cat web/version.html web/three.js web/game.js web/theme.mp3 web/theme-small.mp3 web/caught.mp3 web/shout.mp3 web/fonts/* web/manifest.webmanifest web/icons/* web/packs/version src/head.html src/boot.js src/sw.js | cksum | cut -d' ' -f1)
sed "s/@PACK_BUILD@/$version/" src/[1-7]-*.js > web/game.js
sizes=$(cd web && for f in three.js game.js fonts/*.woff2; do printf "'%s': %s, " "$f" "$(wc -c < "$f" | tr -d ' ')"; done)
(sed '/@FONTS@/d' src/head.html; printf '    <script>\n'; sed "s|/\*SIZES\*/|$sizes|" src/boot.js; printf '    </script>\n</body>\n</html>\n') | sed "s/@RELEASE@/$release/" > web/index.html
sed "s/@VERSION@/$version/" src/sw.js > web/sw.js
