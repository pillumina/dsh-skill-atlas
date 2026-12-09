import { Config } from '@remotion/cli/config'
import fs from 'node:fs'
import path from 'node:path'

// Remotion bundles this file with esbuild, so __dirname points into
// node_modules and means nothing here. Walk up from the working directory
// until the repository root shows up: it holds both the screenshots and the
// plugin icon, and serving them from there keeps one copy of every asset.
function findRepoRoot(start: string): string {
  let dir = path.resolve(start)
  for (let i = 0; i < 8; i++) {
    const hasIcon = fs.existsSync(path.join(dir, 'icon.svg'))
    const hasShots = fs.existsSync(path.join(dir, 'docs', 'images'))
    if (hasIcon && hasShots) return dir
    const parent = path.dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  throw new Error(`no repository root above ${start}: expected icon.svg and docs/images`)
}

const repoRoot = findRepoRoot(process.cwd())
Config.setPublicDir(repoRoot)

// Render with the installed Chrome instead of downloading Remotion's own
// headless shell.
Config.setBrowserExecutable('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')

// PNG frames, so the sequence can be handed to img2webp for an animated WebP.
Config.setVideoImageFormat('png')
Config.setOverwriteOutput(true)
Config.setChromiumOpenGlRenderer('angle')
