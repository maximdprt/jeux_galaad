"""Primitives de maillage communes aux armes de GRAVIPOULPE (d'après atelier/blender/equipage.py).

Repère de travail : +X vers le canon, +Z vers le haut, +Y à gauche du tireur.
Tout est peint en couleurs de sommets ; la « matière » (peau, métal, gomme, lumière, porcelaine)
est rangée dans l'abscisse UV, pour que le jeu dessine une arme entière en un seul appel.
"""
from math import sin, cos, pi, sqrt
from mathutils import Vector as V, Euler

tau = pi * 2
X, Y, Z = V((1, 0, 0)), V((0, 1, 0)), V((0, 0, 1))
PEAU, METAL, GOMME, LUMIERE, PORCELAINE = range(5)
gold = 'ffbd46'; brass = 'ae5213'; ivory = 'fff6de'; white = 'ffffff'; rubber = '121429'; black = '09071a'; aqua = '00edf9'

pieces = {}       # nom de pièce -> {'verts','faces','cols','mats'}
_courante = 'Corps'
detail = 1.0      # facteur de finesse, réglé par arme pour tenir le budget de triangles


def vider(facteur=1.0):
    global _courante, detail
    pieces.clear(); _courante = 'Corps'; detail = facteur


def piece(nom='Corps'):
    """Les formes suivantes vont dans cette pièce (Corps, Queue, Soupape, Coeur)."""
    global _courante
    _courante = nom


def finesse(n, taille, mini):
    """Nombre de segments selon la taille réelle : les gros galbes restent ronds, les détails s'allègent."""
    return max(mini, round(n * min(1, detail * (.34 + 6.2 * taille))))


def rgb(h):
    return tuple(((int(h[k:k + 2], 16) / 255 + .055) / 1.055) ** 2.4 for k in (0, 2, 4)) + (1.,)


def put(pts, faces, c, mat=0):
    p = pieces.setdefault(_courante, {'verts': [], 'faces': [], 'cols': [], 'mats': []})
    n = len(p['verts'])
    p['verts'].extend(pts); p['cols'].extend([rgb(c)] * len(pts)); p['mats'].extend([mat] * len(pts))
    p['faces'].extend(tuple(n + i for i in f) for f in faces)


def grid(n, r, loop=False):
    return [(j * n + i, j * n + (i + 1) % n, ((j + 1) % r) * n + (i + 1) % n, ((j + 1) % r) * n + i)
            for j in range(r if loop else r - 1) for i in range(n)]


def ball(o, r, c, m=0, rot=(0, 0, 0), n=20, h=12):
    a, d, e = (r, r, r) if isinstance(r, (int, float)) else r
    gros = sorted((a, d, e))[1]
    n, h = finesse(n, gros, 6), finesse(h, gros, 4)
    M = Euler(rot).to_matrix()

    def p(x, y, z): return V(o) + M @ V((x * a, y * d, z * e))
    pts = [p(cos(t) * cos(u), sin(t) * cos(u), sin(u)) for j in range(1, h) for u in [(j / h - .5) * pi]
           for i in range(n) for t in [tau * i / n]]
    k = len(pts); pts.extend([p(0, 0, -1), p(0, 0, 1)])
    faces = grid(n, h - 1) + [(k, (i + 1) % n, i) for i in range(n)] + [(k + 1, k - n + i, k - n + (i + 1) % n) for i in range(n)]
    put(pts, faces, c, m)


def basis(axis):
    a = V(axis).normalized(); u = a.cross(Z if abs(a.z) < .92 else X).normalized()
    return u, a.cross(u), a


def lathe(o, axis, profil, c, m=1, n=32, loop=False):
    n = finesse(n, max(r for r, _ in profil), 6)
    u, v, a = basis(axis)
    pts = [V(o) + a * z + (u * cos(t) + v * sin(t)) * r for r, z in profil for i in range(n) for t in [tau * i / n]]
    faces = grid(n, len(profil), loop)
    if not loop: faces += [tuple(reversed(range(n))), tuple(range(len(pts) - n, len(pts)))]
    put(pts, faces, c, m)


def ring(o, axis, r, d, c, m=1, n=36, k=8):
    k = 5 if d < .006 else 6 if d < .01 else 8
    lathe(o, axis, [(r + d * cos(tau * j / k), d * sin(tau * j / k)) for j in range(k)], c, m, n, True)


def disk(o, axis, r, d, c, m=1, n=32):
    b = min(d * .27, r * .12)
    lathe(o, axis, [(r - b, -d / 2), (r, -d / 2 + b), (r, d / 2 - b), (r - b, d / 2)], c, m, n)


def spline(points, count=4):
    p = list(map(V, points)); p = [p[0]] + p + [p[-1]]
    return [((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t ** 3) * .5
            for a, b, c, d in zip(p, p[1:], p[2:], p[3:]) for i in range(count) for t in [i / count]] + [p[-1]]


def tube(path, rad, col, m=0, n=10, ell=1):
    p = list(map(V, path)); pts = []
    gros = max(rad(i / 8) for i in range(9)) if callable(rad) else rad
    n = finesse(n, gros * 2, 4)
    for j, o in enumerate(p):
        t = (p[min(len(p) - 1, j + 1)] - p[max(0, j - 1)]).normalized()
        if j == 0: u = basis(t)[0]
        u = (u - t * u.dot(t)).normalized(); v = t.cross(u)
        f = j / (len(p) - 1); r = rad(f) if callable(rad) else rad
        for i in range(n):
            a = tau * i / n; pts.append(o + (u * cos(a) + v * (sin(a) * ell)) * r)
    put(pts, grid(n, len(p)) + [tuple(reversed(range(n))), tuple(range(len(pts) - n, len(pts)))], col, m)


def strand(p, r, c, m=0, n=9, ell=1):
    gros = max(r(i / 8) for i in range(9)) if callable(r) else r
    pas = sum((V(b) - V(a)).length for a, b in zip(p, p[1:])) / (len(p) - 1)
    tube(spline(p, 2 if gros < .006 else max(3, min(6, round(pas / .03)))), r, c, m, n, ell)


def oval(x, z, a, h, w, c, m=0, y=0, tilt=0):
    ball((x, y, z), (a, w, h), c, m, (0, -tilt, 0), 26 if a > .04 else 14, 16 if a > .04 else 8)


def fin(coords, y, c, width=.032):
    """Lame courbe aux flancs bombés."""
    p = spline([(x, y, z) for x, z in coords], 3)
    line = p + list(reversed(spline([(coords[0][0], y, coords[0][1]), (coords[-1][0], y, coords[-1][1])], 3)[1:-1]))
    mid = sum(line, V()) / len(line); count = len(line); vs = []; faces = []
    for side in (-1, 1):
        for f in [.06, .78, 1]:
            for v in line: vs.append(mid + (v - mid) * f + Y * (side * width * sqrt(1 - f * f)))
    for a, d in [(0, 1), (1, 2), (2, 5), (5, 4), (4, 3)]:
        for i in range(count):
            j = (i + 1) % count; faces.append((a * count + i, a * count + j, d * count + j, d * count + i))
    faces.extend([tuple(reversed(range(count))), tuple(range(count * 3, count * 4))])
    put(vs, faces, c, 0)
