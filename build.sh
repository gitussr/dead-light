#!/bin/sh
# Joins the files in src/ into the one-file game, index.html
cd "$(dirname "$0")"
(cat src/head.html; cat src/[1-6]-*.js | sed 's/^\(.\)/        \1/'; printf '    </script>\n</body>\n</html>\n') > index.html
