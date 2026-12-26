#!/bin/sh
# Joins the files in src/ into the one-file game, index.html. The title music is packed inside it as text
cd "$(dirname "$0")"
(cat src/head.html
 printf "        const THEME_MP3 = '"; base64 < src/theme.mp3 | tr -d '\r\n'; printf "';\n"
 cat src/[1-6]-*.js | sed 's/^\(.\)/        \1/'; printf '    </script>\n</body>\n</html>\n') > index.html
