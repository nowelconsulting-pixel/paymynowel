import ast, sys, pathlib, collections
root = pathlib.Path(sys.argv[1])
mods = {}
for p in sorted(root.glob('sellbird/**/*.py')):
    name = '.'.join(p.relative_to(root).with_suffix('').parts)
    if name.endswith('.__init__'): name = name[:-9]
    mods[name] = p
rev = collections.defaultdict(set); fwd = collections.defaultdict(set); lazy = collections.defaultdict(set)
for name, p in mods.items():
    tree = ast.parse(p.read_text())
    pkg = name if p.name == '__init__.py' else name.rsplit('.',1)[0]
    toplevel = set(id(n) for n in tree.body)
    for node in ast.walk(tree):
        targets = []
        if isinstance(node, ast.Import):
            targets = [a.name for a in node.names]
        elif isinstance(node, ast.ImportFrom):
            if node.level:
                base = pkg.split('.')
                base = base[:len(base)-node.level+1]
                m = '.'.join(base + ([node.module] if node.module else []))
            else:
                m = node.module or ''
            targets = [m] + [m+'.'+a.name for a in node.names]
        for t in targets:
            if t in mods and t != name:
                fwd[name].add(t); rev[t].add(name)
                if id(node) not in toplevel: lazy[name].add(t)
for t in sys.argv[2:]:
    print(f"## {t} <- importé par: " + ', '.join(sorted(m.replace('sellbird.','')+('*' if t in lazy[m] else '') for m in rev[t])))
