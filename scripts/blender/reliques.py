"""Résonance (narval) et Éclipse (baudroie), d'après Claude-Eau/Refs/Concepts.png.

Même langage que les autres armes : un animal verni, des bagues de métal, un réservoir d'eau.
« a » est le module arsenal.py : il fournit la palette en cours, le regard et la poignée avant.
"""
from outils import *


def lame(dehors, dedans, y, w, c, m=0, n=10):
    """Lame bombée tendue entre deux courbes (x, z) de même longueur."""
    n = finesse(n, .1, 6)
    A = spline([(x, y, z) for x, z in dehors], 4); B = spline([(x, y, z) for x, z in dedans], 4)
    pts = []
    for i, (p, q) in enumerate(zip(A, B)):
        f = i / (len(A) - 1); mid, half = (p + q) / 2, (p - q) / 2
        for k in range(n):
            t = tau * k / n
            pts.append(mid + half * cos(t) + Y * (w * sin(t) * min(1, half.length / .03) * (1 - .35 * f)))
    put(pts, grid(n, len(A)) + [tuple(reversed(range(n))), tuple(range(len(pts) - n, len(pts)))], c, m)


def miroir(courbe, s, axe=.06):
    return [(x, axe + s * (z - axe)) for x, z in courbe]


def entre(A, B, f):
    return [(x + (u - x) * f, z + (v - z) * f) for (x, z), (u, v) in zip(A, B)]


def dents(courbe, s, y, taille, c):
    for x, z in courbe:
        lathe((x, y, z), (.15, 0, -s), [(taille * .42, -taille * .3), (taille * .3, taille * .35), (.001, taille)], c, 4, 9)


def resonance(a):
    base, dark, light, metal = a.base, a.dark, a.light, a.metal
    # Tête de narval : dos ivoire moucheté, ventre bleu-gris
    oval(.315, .062, .155, .104, .108, base)
    oval(.33, .012, .15, .068, .1, dark)
    for q in range(16):
        u = q * 2.4; x = .2 + (q * .618 % 1) * .2; t = .35 + (q * .381 % 1) * 2.4
        e = sqrt(max(.05, 1 - ((x - .315) / .155) ** 2))
        oval(x, .062 + .103 * e * sin(t), .008 + .004 * sin(u), .006, .008, dark, 4, .107 * e * cos(t))
    a.gaze(.36, .098, .094)
    for s in (-1, 1): fin([(.27, .02), (.225, -.03), (.16, -.075), (.29, -.045), (.34, .01)], s * .1, base, .016)
    fin([(.2, .155), (.225, .195), (.205, .22), (.29, .2), (.33, .16)], 0, metal, .013)
    # Bagues de cuivre du résonateur
    for x, r, d, c, m in [(.435, .094, .013, metal, 1), (.462, .088, .008, light, 3), (.487, .092, .012, metal, 1)]:
        ring((x, 0, .06), X, r, d, c, m, 36)
    disk((.45, 0, .06), X, .078, .07, rubber, 1, 28); disk((.488, 0, .06), X, .05, .014, light, 3, 24)
    # Deux défenses : les branches du diapason
    haut = [(.44, .13), (.53, .185), (.62, .178), (.74, .14), (.86, .086)]
    bas = [(.44, .09), (.53, .116), (.62, .115), (.74, .1), (.86, .08)]
    for s in (-1, 1):
        H, B = miroir(haut, s), miroir(bas, s)
        lame(H, B, 0, .036, base)
        strand([(x, 0, z + s * .001) for x, z in H], .0065, metal, 1, 8)
        for y in (-1, 1):
            lame(entre(H, B, .32)[1:], entre(H, B, .62)[1:], y * .025, .011, light, 3, 8)
            for q in range(4):  # sillons torsadés de la défense
                x = .5 + q * .075; z0 = .178 - q * .022; z1 = .1 - q * .004
                strand([(x, y * .012, .06 + s * (z0 - .06)), (x + .014, y * .036, .06 + s * ((z0 + z1) / 2 - .06)), (x + .03, y * .016, .06 + s * (z1 - .06))], .0045, metal, 1, 6)
        disk((.62, 0, .06 + s * .052), Z, .024, .018, metal, 1, 18); disk((.62, 0, .06 + s * .041), Z, .015, .008, light, 3, 14)
    # Cristal suspendu, animé par le jeu
    a.reperes['Coeur'] = (.62, 0, .06)
    piece('Coeur')
    P = [V((.62 + x * .033, y * .033, .06 + z * .04)) for x, y, z in [(1, 0, 0), (0, 1, 0), (-1, 0, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)]]
    for i in range(4):
        for t in ((i, (i + 1) % 4, 4), ((i + 1) % 4, i, 5)): put([P[k] for k in t], [(0, 1, 2)], 'c8fbff' if (i + t[2]) % 2 else light, 3)
    ring((.62, 0, .06), Z, .06, .0022, light, 3, 40); ring((.62, 0, .06), (.25, .2, 1), .074, .0018, metal, 1, 40)
    piece('Queue')
    strand([(-.04, 0, -.02), (-.12, 0, .03), (-.19, 0, .035)], lambda f: .045 - .025 * f, base, 0, 12)
    for s in (-1, 1): lame([(-.17, .06), (-.25, .05), (-.29, .035)], [(-.17, .015), (-.22, .02), (-.29, .03)], s * .035, .05, base)
    piece()
    a.poignee(.29, -.035)


def eclipse(a):
    base, dark, light, metal = a.base, a.dark, a.light, a.metal
    # Corps trapu de baudroie
    oval(.265, .062, .15, .118, .125, base)
    oval(.29, .0, .14, .07, .112, dark)
    for s in (-1, 1):
        for q in range(5): ball((.2 + q * .03, s * (.112 + .008 * sin(q * 2)), .02 + .022 * (q % 3)), .008, metal, 1)
        fin([(.24, .03), (.185, -.0), (.125, -.055), (.25, -.045), (.31, .01)], s * .118, metal, .014)
        for q in range(3): oval(.17 + .03 * q, .1 + .012 * q, .006, .026, .006, light, 3, s * (.098 + .006 * q), .3)
    for x, h in [(.17, .055), (.225, .075), (.28, .06)]:
        fin([(x - .03, .15), (x - .055, .16 + h), (x - .07, .175 + h), (x + .005, .165 + h * .7), (x + .03, .16)], 0, light, .009)
    a.gaze(.315, .125, .1)
    ring((.385, 0, .06), X, .098, .014, metal, 1, 36); disk((.375, 0, .06), X, .09, .05, dark, 1, 30)
    disk((.4, 0, .06), X, .05, .016, light, 3, 24); ring((.402, 0, .06), X, .062, .006, metal, 1, 28)
    # Mâchoires en croissant, braise au cœur et crocs
    haut = [(.31, .13), (.375, .235), (.485, .262), (.605, .21), (.7, .108)]
    bas = [(.36, .092), (.415, .152), (.495, .172), (.595, .15), (.7, .102)]
    for s in (-1, 1):
        H, B = miroir(haut, s), miroir(bas, s)
        lame(H, B, 0, .046, base, 0, 12)
        strand([(x, 0, z + s * .001) for x, z in H], .0075, metal, 1, 8)
        for y in (-1, 1): lame(entre(H, B, .2)[1:], entre(H, B, .74)[1:], y * .026, .024, light, 3, 8)
        dents([(x, z) for x, z in miroir([(.43, .158), (.475, .168), (.57, .158), (.615, .144), (.655, .125)], s)], s, .02, .034, ivory)
        dents([(x, z) for x, z in miroir([(.45, .164), (.59, .152), (.635, .135)], s)], s, -.02, .034, ivory)
        strand([(.523, 0, .06 + s * .17), (.523, 0, .06 + s * .085)], .009, metal, 1, 8)
        ring((.523, 0, .06 + s * .088), Z, .026, .004, light, 3, 22)
    # Leurre de la baudroie
    strand([(.25, 0, .17), (.215, 0, .235), (.25, 0, .285), (.31, 0, .28)], lambda f: .011 - .006 * f, dark, 0, 8)
    ball((.32, 0, .272), .02, 'ffd27a', 3)
    # Singularité, animée par le jeu
    a.reperes['Coeur'] = (.523, 0, .06)
    piece('Coeur')
    ball((.523, 0, .06), .052, '020105', 2, n=26, h=16)
    ring((.523, 0, .06), (1, 0, 0), .056, .006, light, 3, 40)
    for r, d, c in [(.075, .0035, 'ffb520'), (.094, .0028, light), (.11, .002, 'ffb520')]: ring((.523, 0, .06), (.18, .12, 1), r, d, c, 3, 44)
    piece('Queue')
    strand([(-.03, 0, -.02), (-.1, 0, .02), (-.15, 0, .03)], lambda f: .05 - .02 * f, base, 0, 12)
    for q in (-1, 0, 1): fin([(-.13, .03 + q * .02), (-.2, .05 + q * .055), (-.26, .035 + q * .075), (-.2, .02 + q * .035), (-.14, .02 + q * .012)], 0, metal if q else light, .01)
    piece()
    a.poignee(.265, -.045)
