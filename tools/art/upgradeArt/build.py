"""The upgrade sheets' drawings (a video game, the strike game's wall sheets): build one unit's drawings, offline.

  python tools/art/upgradeArt/build.py <unit> [<unit> ...] [--render] [--only <node>] [--cache <dir>]

For each unit (units/<unit>.py): its Blender passes (blend.py, headless, from the unit's glb; with --render, or when a
pass is missing or its pose changed), then each node's drawing (draw.py), copied onto film (film_copy.py), written to
assets/ui/upgrades/<node>.webp (the base drawing: <unit>-base.webp), transparent where the film is clear. The typed
labels a drawing carries (the lane's 150 M and 250 M) are not drawn: assets/ui/upgrades/upgrades.json gives each
one's place (u, v across the drawing, its top centre) for the sheet to type.
Blender runs through the machine's heavy queue when HEAVY_LOCK names it (MERGE's tools/heavyLock.mjs).
"""
import os, sys, json, subprocess, importlib, time, argparse, hashlib
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import film_copy as FC
import camera as HP

REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
OUT = os.path.join(REPO, 'assets', 'ui', 'upgrades')
BLENDER = os.environ.get('BLENDER', r'C:\Program Files\Blender Foundation\Blender 5.2\blender.exe')


def render_passes(unit, mod, cache, force):
    dirs = {}
    for name, P in mod.PASSES.items():
        d = os.path.join(cache, unit, name.replace('@', '_')); os.makedirs(d, exist_ok=True)
        pose = json.dumps(P, sort_keys=True)
        key = hashlib.sha1((pose + mod.GLB).encode()).hexdigest()[:12]
        stamp = os.path.join(d, 'key.txt')
        fresh = os.path.exists(os.path.join(d, 'tone.png')) and os.path.exists(stamp) and open(stamp).read() == key
        if force or not fresh:
            pj = os.path.join(d, 'pose.json'); open(pj, 'w').write(pose)
            cmd = [BLENDER, '-b', '-y', '--factory-startup', '--python', os.path.join(HERE, 'blend.py'), '--',
                   os.path.join(REPO, mod.GLB), pj, d]
            lock = os.environ.get('HEAVY_LOCK')
            if lock: cmd = ['node', lock, 'run', '--check', '--label', 'upart', '--'] + cmd
            t0 = time.time()
            r = subprocess.run(cmd, capture_output=True, text=True)
            if 'DONE' not in r.stdout:
                sys.stderr.write(r.stdout[-3000:] + r.stderr[-3000:]); raise SystemExit('blender failed: %s %s' % (unit, name))
            open(stamp, 'w').write(key)
            print('  pass %-10s %.1f s' % (name, time.time() - t0))
        dirs[name] = d
    return dirs


def asset_name(unit, node):
    return '%s-base' % unit if node == unit else node


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('units', nargs='+')
    ap.add_argument('--render', action='store_true')
    ap.add_argument('--only', default=None)
    ap.add_argument('--cache', default=os.path.join(os.environ.get('TEMP', '/tmp'), 'sdg-upgradeArt'))
    a = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)
    mp = os.path.join(OUT, 'upgrades.json')
    manifest = json.load(open(mp)) if os.path.exists(mp) else {}
    for unit in a.units:
        mod = importlib.import_module('units.' + unit)
        print(unit)
        passes = render_passes(unit, mod, a.cache, a.render)
        for node in mod.NODES:
            if a.only and node != a.only: continue
            t0 = time.time()
            art, labels = mod.compose(node, passes)
            clean = art.image()
            cop = FC.copied(clean)
            name = asset_name(unit, node)
            clean.save(os.path.join(a.cache, unit, name + '-clean.png'))
            path = os.path.join(OUT, name + '.webp')
            cop.save(path, 'WEBP', lossless=True, quality=100, method=6, exact=False)
            W, H = cop.size
            manifest[node] = dict(file=name + '.webp', w=W, h=H,
                                  labels={t: [round(x / W, 4), round(y / H, 4)] for t, (x, y) in labels.items()})
            print('  %-18s %6.1f KB  %.1f s' % (name, os.path.getsize(path) / 1024, time.time() - t0))
    manifest = dict(sorted(manifest.items()))
    open(mp, 'w').write(json.dumps(manifest, indent=1) + '\n')


if __name__ == '__main__':
    main()
