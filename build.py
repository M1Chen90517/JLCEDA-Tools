from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import json
root = Path(__file__).resolve().parent
manifest = (root / 'extension.json').read_text(encoding='utf-8-sig')
json.loads(manifest)
core = (root / 'bom.js').read_text(encoding='utf-8-sig').split("if (typeof module")[0]
plugin = (root / 'plugin.js').read_text(encoding='utf-8-sig')
code = 'var edaEsbuildExportName = (function(){\n' + core + (root / 'audit.js').read_text(encoding='utf-8-sig') + plugin + '\n})();'
with ZipFile(str(root / 'M1-BOM.eext'), 'w', ZIP_DEFLATED) as package:
    package.writestr('extension.json', manifest)
    package.writestr('dist/index.js', code)
