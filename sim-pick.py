#!/usr/bin/env python3
"""Выбирает устройства для прогона из `xcrun simctl list devices available -j`: печатает «UDID|имя|runtime» для iPhone и iPad."""
import json, re, subprocess, sys
kind = sys.argv[1]
major = sys.argv[2] if len(sys.argv) > 2 else None
d = json.loads(subprocess.check_output(['xcrun', 'simctl', 'list', 'devices', 'available', '-j']))['devices']
def ver(k):
    m = re.search(r'iOS-(\d+)-(\d+)', k); return (int(m.group(1)), int(m.group(2))) if m else (0, 0)
rts = sorted([k for k in d if 'iOS' in k and d[k] and (not major or ver(k)[0] == int(major))], key=ver, reverse=True)
prefs = {'iPhone': ['iPhone 16 Pro', 'iPhone 17 Pro', 'iPhone 16', 'iPhone 15 Pro', 'iPhone 15'],
         'iPad': ['iPad (A16)', 'iPad Pro 11-inch (M4)', 'iPad Air 11-inch (M3)', 'iPad Air 11-inch (M2)', 'iPad (10th generation)', 'iPad Pro 11-inch (M5)']}[kind]
for rt in rts:
    devs = d[rt]
    names = {x['name']: x for x in devs}
    for p in prefs:
        if p in names: print(names[p]['udid'] + '|' + p + '|' + rt.split('.')[-1]); sys.exit(0)
    for x in devs:
        if x['name'].startswith(kind): print(x['udid'] + '|' + x['name'] + '|' + rt.split('.')[-1]); sys.exit(0)
sys.exit(1)
