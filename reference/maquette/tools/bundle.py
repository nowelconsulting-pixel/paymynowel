"""Construit nowel-rh-maquette.html : un fichier unique (styles et scripts intégrés), comme tools/bundle.py de GRAFFAGNINO.
Usage : python3 -I tools/bundle.py  (depuis la racine de la maquette)"""
import re, pathlib, sys
root = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '.')
html = (root / 'index.html').read_text(encoding='utf-8')
css = (root / 'css/app.css').read_text(encoding='utf-8')
html = html.replace('<link rel="stylesheet" href="css/app.css">', '<style>\n' + css + '\n</style>')
def js(m):
    code = (root / m.group(1)).read_text(encoding='utf-8').replace('</script', '<\\/script')
    return '<script>/* ' + m.group(1) + ' */\n' + code + '\n</script>'
html = re.sub(r'<script src="([^"]+)"></script>', js, html)
(root / 'nowel-rh-maquette.html').write_text(html, encoding='utf-8')
print('ok', len(html), 'octets')
