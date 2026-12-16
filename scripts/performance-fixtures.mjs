import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import sharp from "sharp"

// Called only for an isolated production build. No downloads or repository assets.
export async function sampleImages(root) {
  const dir = join(root, "public", "performance-fixture")
  await mkdir(dir)
  const width = 1600, height = 1000
  const pixels = Buffer.alloc(width * height * 3)
  let seed = 7
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 3
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const noise = (seed >>> 27) - 16
      const ridge = y > 550 + 155 * Math.sin(x / 244) - 80 * Math.cos(x / 65)
      const sun = Math.hypot(x - 1000, y - 228) < 112
      pixels[p] = noise + (ridge ? 32 : sun ? 235 : 105 + y / 8)
      pixels[p+1] = noise + (ridge ? 120 - y / 20 : sun ? 165 : 184 + y / 22)
      pixels[p+2] = noise + (ridge ? 100 : sun ? 66 : 201 + y / 45)
    }
  }
  const image = sharp(pixels, { raw: { width, height, channels: 3 } })
  for (let i = 1; i <= 12; i++) {
    await image.clone().modulate({ hue: 12 * i }).jpeg({ quality: 90 }).toFile(join(dir, i + ".jpg"))
  }
}
