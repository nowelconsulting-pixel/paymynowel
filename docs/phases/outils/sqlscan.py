"""Inventaire SQL de Sellbird : chaque littéral SQL, sa fonction, ses tables, ses constructions SQLite."""
import ast, re, sys, pathlib, json
root = pathlib.Path(sys.argv[1])
SQL_START = re.compile(r'^\s*(SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|PRAGMA|WITH|REPLACE|BEGIN|VACUUM)\b')
SQLITE = [
 ('?', re.compile(r'\?')),
 ('INSERT OR IGNORE', re.compile(r'INSERT\s+OR\s+IGNORE', re.I)),
 ('INSERT OR REPLACE', re.compile(r'INSERT\s+OR\s+REPLACE|^\s*REPLACE\s+INTO', re.I)),
 ('ON CONFLICT', re.compile(r'ON\s+CONFLICT', re.I)),
 ('PRAGMA', re.compile(r'PRAGMA', re.I)),
 ('rowid', re.compile(r'\browid\b', re.I)),
 ('json_extract', re.compile(r'json_extract|json_each|json_valid|json_group_array|json_object|->>', re.I)),
 ('julianday', re.compile(r'julianday', re.I)),
 ('datetime()', re.compile(r"\b(datetime|date|strftime)\s*\(", re.I)),
 ('AUTOINCREMENT', re.compile(r'AUTOINCREMENT', re.I)),
 ('COLLATE NOCASE', re.compile(r'COLLATE\s+NOCASE', re.I)),
 ('IFNULL', re.compile(r'\bIFNULL\s*\(', re.I)),
 ('GROUP_CONCAT', re.compile(r'GROUP_CONCAT', re.I)),
 ('substr/instr', re.compile(r'\b(instr|substr)\s*\(', re.I)),
 ('LIKE (casse)', re.compile(r'\bLIKE\b', re.I)),
 ('RETURNING', re.compile(r'\bRETURNING\b', re.I)),
 ('booléen 0/1', re.compile(r'=\s*[01]\b(?!\.)')),
 ('sqlite_master', re.compile(r'sqlite_master|sqlite_sequence', re.I)),
 ('changes()', re.compile(r'\bchanges\s*\(|last_insert_rowid', re.I)),
 ('typage souple', re.compile(r'\bCAST\s*\(|typeof\s*\(', re.I)),
 ('LIMIT -1', re.compile(r'LIMIT\s+-1', re.I)),
 ('min/max scalaire', re.compile(r'\b(MAX|MIN)\s*\([^()]*,', re.I)),
]
FRAG = re.compile(r'(^|\s|\()(FROM|WHERE|ORDER BY|GROUP BY|LEFT JOIN|JOIN|AND|OR|SET|VALUES|ON CONFLICT|LIMIT|IN \(|NOT IN|EXISTS)\b')
FRAG2 = re.compile(r'\b(SELECT .* FROM|datetime\(|julianday|json_each|json_extract|rowid)\b')
TABLE_RE = re.compile(r'\b(?:FROM|JOIN|INTO|UPDATE|TABLE(?:\s+IF\s+(?:NOT\s+)?EXISTS)?|INDEX\s+(?:IF\s+NOT\s+EXISTS\s+)?\w+\s+ON)\s+([a-z_][a-z0-9_]*)', re.I)
KW = {'select','where','set','values','json_each','pragma_table_info','excluded','sqlite_master'}
def text_of(node):
    if isinstance(node, ast.Constant) and isinstance(node.value, str): return node.value
    if isinstance(node, ast.JoinedStr):
        out=[]
        for v in node.values:
            out.append(v.value if isinstance(v, ast.Constant) else '{…}')
        return ''.join(out)
    if isinstance(node, ast.BinOp) and isinstance(node.op, (ast.Add, ast.Mod)):
        a, b = text_of(node.left), text_of(node.right)
        if a is None and b is None: return None
        return (a or '{…}') + ('' if isinstance(node.op, ast.Add) else '%') + (b or '{…}')
    return None
rows=[]
for p in sorted(root.glob('sellbird/**/*.py')):
    rel = str(p.relative_to(root))
    tree = ast.parse(p.read_text())
    parents = {}
    for n in ast.walk(tree):
        for c in ast.iter_child_nodes(n): parents[c]=n
    seen=set()
    for n in ast.walk(tree):
        if not isinstance(n,(ast.Constant, ast.JoinedStr, ast.BinOp)): continue
        if parents.get(n) is not None and isinstance(parents[n], (ast.BinOp, ast.JoinedStr)) and text_of(parents[n]) is not None: continue
        t = text_of(n)
        if not t: continue
        t = re.sub(r'^(\s*--[^\n]*\n)+', '', t)
        frag = False
        if not SQL_START.match(t):
            if FRAG.search(t) and not isinstance(parents.get(n), ast.Expr) and not re.search(r'[a-z]{3,} [a-z]{3,} [a-z]{3,} [a-z]{3,}', re.sub(r'\b[a-z_]+\.[a-z_]+|\b[a-z_]+\b(?= *[=<>!(,)]|$)', '', t)) or FRAG2.search(t):
                frag = True
            else: continue
        if len(t.strip()) < 8 or ' ' not in t.strip(): continue
        if isinstance(parents.get(n), ast.Expr): continue  # docstrings
        # fonction englobante
        f = n; fn = '<module>'
        while f in parents:
            f = parents[f]
            if isinstance(f,(ast.FunctionDef, ast.AsyncFunctionDef)): fn=f.name; break
        if (rel, n.lineno) in seen: continue
        seen.add((rel, n.lineno))
        op = 'FRAGMENT' if frag else SQL_START.match(t).group(1).upper()
        if op == 'WITH':
            m = re.search(r'\)\s*(SELECT|INSERT|UPDATE|DELETE)\b', t, re.I); op = 'WITH/'+(m.group(1).upper() if m else '?')
        tables = sorted({m.group(1).lower() for m in TABLE_RE.finditer(t)} - KW)
        flags = [k for k,r in SQLITE if r.search(t)]
        dyn = '{…}' in t
        rows.append(dict(file=rel, line=n.lineno, func=fn, op=op, tables=tables, flags=flags, dynamic=dyn, sql=' '.join(t.split())[:160]))
json.dump(rows, open(sys.argv[2],'w'), ensure_ascii=False, indent=0)
print(len(rows))
import collections
print(collections.Counter(r['file'] for r in rows).most_common())
print(collections.Counter(f for r in rows for f in r['flags']).most_common())
