"""Rebuild ../index.html (Pitboss) from the sources in this folder.

    npm install          # fetches manifold-3d into src/node_modules
    python3 build.py

The page is fully self-contained: the geometry kernel (manifold-3d, WebAssembly) is
inlined as base64, so it runs offline and needs no server-side code.
"""
import json, base64, os
here = os.path.dirname(os.path.abspath(__file__))
rd = lambda p, m='r': open(os.path.join(here, p), m).read()
page, core, ui, tmpl = rd('page.html'), rd('core.js'), rd('ui.js'), rd('template.dxf')
man = rd('node_modules/manifold-3d/manifold.js')
assert man.rstrip().endswith('export default Module;')
man = man.rstrip()[:-len('export default Module;')]
wasm = base64.b64encode(rd('node_modules/manifold-3d/manifold.wasm', 'rb')).decode()
lic = '/* manifold-3d (Apache-2.0) https://github.com/elalish/manifold */\n'
data = 'const DXF_TEMPLATE = ' + json.dumps(tmpl) + ';\nconst WASM_B64 = "' + wasm + '";'
for s in (core, ui, man, data):
    assert '</script' not in s.lower()
kit, kitwasm = rd('vendor/dwgkit.js'), rd('vendor/cadwasm.wasm.gz.b64').strip()   # DWG writing: acadrust (MPL-2.0) as WebAssembly, with its loader
assert '</script' not in kit.lower()
out = page.replace('/*__DWGWASM__*/', kitwasm).replace('/*__DWGKIT__*/', kit).replace('/*__CORE__*/', core).replace('/*__DATA__*/', data).replace('/*__MANIFOLD__*/', lic + man).replace('/*__UI__*/', ui)
open(os.path.join(here, '..', 'index.html'), 'w').write(out)
print(f'index.html written, {len(out) / 1e6:.2f} MB')
