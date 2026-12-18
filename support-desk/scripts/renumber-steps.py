"""Shift sample steps: python3 scripts/renumber-steps.py <from> <by>. Steps numbered >= from move up by `by`:
directories, paths inside them, `describe('Step N`, README headings, `yarn step:N` and package.json scripts."""
import json, os, re, subprocess, sys
start, by = int(sys.argv[1]), int(sys.argv[2])
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
dirs = sorted([d for d in os.listdir('steps') if re.match(r'^\d\d-', d)], key=lambda d: -int(d[:2]))
moves = [(d, f"{int(d[:2]) + by:02d}{d[2:]}") for d in dirs if int(d[:2]) >= start]
for old, new in moves: subprocess.run(['git', 'mv', f'steps/{old}', f'steps/{new}'], check=True)
def fix(text):
    for old, new in moves:
        text = text.replace(f'steps/{old}', f'steps/{new}')
    def num(m): n = int(m.group(2)); return f"{m.group(1)}{n + by if n >= start else n}"
    text = re.sub(r"(describe\('Step |^# Step )(\d+)", num, text, flags=re.M)
    text = re.sub(r'yarn step:(\d\d)', lambda m: f"yarn step:{int(m.group(1)) + by if int(m.group(1)) >= start else int(m.group(1)):02d}", text)
    return text
for old, new in moves:
    for root, _, files in os.walk(f'steps/{new}'):
        for f in files:
            if f.endswith(('.ts', '.md', '.yml', '.json')):
                p = os.path.join(root, f); s = open(p).read(); t = fix(s)
                if t != s: open(p, 'w').write(t)
d = json.load(open('package.json')); scripts = {}
for k, v in d['scripts'].items():
    m = re.match(r'^step:(\d\d)(.*)$', k)
    if m and int(m.group(1)) >= start: k = f"step:{int(m.group(1)) + by:02d}{m.group(2)}"
    scripts[k] = fix(v)
d['scripts'] = dict(sorted(scripts.items(), key=lambda kv: (not kv[0].startswith(('build', 'test')), kv[0].startswith('eval:'), kv[0])))
json.dump(d, open('package.json', 'w'), indent=2, ensure_ascii=False); open('package.json', 'a').write('\n')
s = open('../README.md').read()
for old, new in moves:
    s = s.replace(f'[{old}](support-desk/steps/{old})', f'[{new}](support-desk/steps/{new})')
open('../README.md', 'w').write(s)
print(moves)
