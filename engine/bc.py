"""Block compression for the game's texture formats (BC1 colour, BC5 normals), plus mip chains."""
import numpy as np

def blocks(a):
    h, w, c = a.shape
    return a.reshape(h // 4, 4, w // 4, 4, c).transpose(0, 2, 1, 3, 4).reshape(-1, 16, c)

def _to565(c):
    q = np.clip(np.rint(c * np.array([31, 63, 31], 'f4')), 0, [31, 63, 31]).astype('u4')
    return (q[:, 0] << 11) | (q[:, 1] << 5) | q[:, 2]

def _from565(v):
    return np.stack([(v >> 11) / 31, ((v >> 5) & 63) / 63, (v & 31) / 31], 1).astype('f4')

def _fit(px, a, b):
    va, vb = _to565(a), _to565(b)
    swap = va < vb
    va, vb = np.where(swap, vb, va), np.where(swap, va, vb)
    ca, cb = _from565(va), _from565(vb)
    pal = np.stack([ca, cb, (2 * ca + cb) / 3, (ca + 2 * cb) / 3], 1)
    err = ((px[:, :, None] - pal[:, None]) ** 2).sum(3)
    idx = err.argmin(2)
    idx[va == vb] = 0                       # equal ends mean the three-colour mode, where only 0 is safe
    return va, vb, idx, np.take_along_axis(err, idx[..., None], 2)[..., 0].sum(1)

def bc1(a):
    out = []
    for px in np.array_split(blocks(a.astype('f4')), max(1, a.shape[0] * a.shape[1] // (1 << 20))):
        mean = px.mean(1, keepdims=True); d = px - mean
        cov = np.einsum('nij,nik->njk', d, d)
        axis = np.ones((len(px), 3), 'f4') + np.array([0, .1, .05], 'f4')
        for _ in range(8):
            axis = np.einsum('njk,nk->nj', cov, axis); axis /= np.linalg.norm(axis, axis=1, keepdims=True) + 1e-12
        t = np.einsum('nij,nj->ni', d, axis)
        lo, hi = t.min(1, keepdims=True), t.max(1, keepdims=True); inset = (hi - lo) / 32
        m = mean[:, 0]
        best = _fit(px, m + axis * (hi - inset), m + axis * (lo + inset))
        for _ in range(3):                  # solve for the best two ends given the chosen steps
            w = np.array([1, 0, 2 / 3, 1 / 3], 'f4')[best[2]]
            aa, bb, ab = (w * w).sum(1), ((1 - w) ** 2).sum(1), (w * (1 - w)).sum(1)
            det = aa * bb - ab * ab; ok = det > 1e-6; det = np.where(ok, det, 1)
            pa = np.einsum('ni,nij->nj', w, px); pb = np.einsum('ni,nij->nj', 1 - w, px)
            ea = (pa * bb[:, None] - pb * ab[:, None]) / det[:, None]; eb = (pb * aa[:, None] - pa * ab[:, None]) / det[:, None]
            new = _fit(px, np.where(ok[:, None], ea, m).clip(0, 1), np.where(ok[:, None], eb, m).clip(0, 1))
            take = new[3] < best[3]
            best = tuple(np.where(take[:, None] if n.ndim == 2 else take, n, o) for n, o in zip(new, best))
        va, vb, idx, _ = best
        bits = np.zeros(len(px), 'u4')
        for i in range(16): bits |= idx[:, i].astype('u4') << np.uint32(2 * i)
        rec = np.zeros(len(px), [('a', '<u2'), ('b', '<u2'), ('i', '<u4')]); rec['a'], rec['b'], rec['i'] = va, vb, bits
        out.append(rec.tobytes())
    return b''.join(out)

def bc4(a):
    px = np.rint(blocks(a[..., None])[..., 0] * 255).astype('i4')
    hi, lo = px.max(1), px.min(1)
    pal = np.stack([hi, lo] + [((7 - i) * hi + i * lo) / 7 for i in range(1, 7)], 1)
    idx = np.abs(px[:, :, None] - pal[:, None]).argmin(2); idx[hi == lo] = 0
    bits = np.zeros(len(px), 'u8')
    for i in range(16): bits |= idx[:, i].astype('u8') << np.uint64(3 * i)
    out = np.zeros((len(px), 8), 'u1'); out[:, 0], out[:, 1] = hi, lo
    for i in range(6): out[:, 2 + i] = (bits >> np.uint64(8 * i)) & np.uint64(255)
    return out

def bc5(a):
    return np.concatenate([bc4(a[..., 0]), bc4(a[..., 1])], 1).tobytes()

def half(a):
    h, w = a.shape[:2]
    return a.reshape(h // 2, 2, w // 2, 2, -1).mean((1, 3))

lin = lambda s: np.where(s <= .04045, s / 12.92, ((s + .055) / 1.055) ** 2.4)
srgb = lambda l: np.where(l <= .0031308, l * 12.92, 1.055 * np.clip(l, 1e-9, None) ** (1 / 2.4) - .055)

def fill(a, mask):
    """Spread painted colour into the empty gaps, so small mips do not pick up black edges."""
    chain = [(a * mask, mask)]
    while chain[-1][0].shape[0] > 1:
        c, m = half(chain[-1][0]), half(chain[-1][1]); n = np.clip(m, 1e-6, None)
        chain.append((np.where(m > 0, c / n, 0) * (m > 0), (m > 0).astype('f4')))
    up = chain[-1][0]
    for c, m in reversed(chain[:-1]):
        up = np.where(m > 0, c, up.repeat(2, 0).repeat(2, 1))
    return up
