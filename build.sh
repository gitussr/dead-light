#!/bin/sh
# Joins the files in src/ into the game, twice:
#   index.html  one file with everything packed inside it (Three.js, fonts, title music). Open it and play
#   web/        the same game in parts, for a web address: a small page with the loader, which then fetches the rest
cd "$(dirname "$0")"
font() { printf "        @font-face { font-family: '%s'; font-display: block; font-weight: %s; src: url(data:font/woff2;base64,%s) format('woff2'); }\n" "$1" "$3" "$(base64 < "src/fonts/$2.woff2" | tr -d '\r\n')"; }
(sed '/@FONTS@/,$d' src/head.html
 font 'Metal Mania' metal-mania 400; font 'Special Elite' special-elite 400; font Barlow barlow-500 500; font Barlow barlow-600 600
 sed '1,/@FONTS@/d' src/head.html
 printf '    <script>\n'; cat src/three.min.js; printf '\n    </script>\n    <script>\n'
 printf "        const THEME_MP3 = '"; base64 < src/theme.mp3 | tr -d '\r\n'; printf "';\n        const CAUGHT_MP3 = '"; base64 < src/caught.mp3 | tr -d '\r\n'; printf "';\n        const SHOUT_MP3 = '"; base64 < src/shout.mp3 | tr -d '\r\n'; printf "';\n"
 cat src/[1-7]-*.js | sed 's/^\(.\)/        \1/'; printf '    </script>\n</body>\n</html>\n') > index.html

mkdir -p web/fonts web/icons
cp src/version.html web/version.html; sed 's|url(fonts/|url(src/fonts/|; s|href="./"|href="index.html"|' src/version.html > version.html # the story
cp src/three.min.js web/three.js; cat src/[1-7]-*.js > web/game.js
cp src/theme.mp3 src/theme-small.mp3 src/caught.mp3 src/shout.mp3 manifest.webmanifest web/; cp src/fonts/*.woff2 web/fonts/; cp icons/*.png web/icons/
sizes=$(cd web && for f in three.js game.js fonts/*.woff2; do printf "'%s': %s, " "$f" "$(wc -c < "$f" | tr -d ' ')"; done)
(sed '/@FONTS@/d' src/head.html; printf '    <script>\n'; sed "s|/\*SIZES\*/|$sizes|" src/boot.js; printf '    </script>\n</body>\n</html>\n') > web/index.html
sed "s/@VERSION@/$(cat web/index.html web/version.html web/three.js web/game.js web/theme.mp3 web/theme-small.mp3 web/caught.mp3 web/shout.mp3 web/fonts/* web/manifest.webmanifest web/icons/* src/sw.js | cksum | cut -d' ' -f1)/" src/sw.js > web/sw.js
