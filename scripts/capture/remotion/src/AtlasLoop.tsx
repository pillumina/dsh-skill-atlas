import React from 'react'
import { AbsoluteFill, OffthreadVideo, staticFile } from 'remotion'

const SOURCES = {
  zh: staticFile('scripts/capture/remotion/out/flow-loop.mp4'),
  en: staticFile('scripts/capture/remotion/out/flow-loop-en.mp4'),
} as const

/**
 * The recording is a full application window, but the README column is only
 * about 920 px wide. Shown whole, the menu's own text shrinks to six pixels.
 * The hero therefore shows the part that matters — the slash menu, the
 * composer and the caption below it — and nothing else.
 */
const CROP = { x: 610, y: 115, width: 976, height: 626 }

/**
 * The README hero: one recorded interaction, looping. The first and last
 * frames are the same state — an empty composer and no menu — so the seam is
 * invisible.
 */
export const AtlasLoop: React.FC<{ locale: 'zh' | 'en' }> = ({ locale }) => {
  return (
    <AbsoluteFill style={{ backgroundColor: '#f4f5f7', overflow: 'hidden' }}>
      <CropFrame crop={CROP} sourceWidth={1920} sourceHeight={1080}>
        <OffthreadVideo src={SOURCES[locale]} style={{ width: '100%', height: '100%' }} />
      </CropFrame>
    </AbsoluteFill>
  )
}

/**
 * Show one region of a wider frame, filling the composition with it.
 */
const CropFrame: React.FC<{
  crop: { x: number; y: number; width: number; height: number }
  sourceWidth: number
  sourceHeight: number
  children: React.ReactNode
}> = ({ crop, sourceWidth, sourceHeight, children }) => {
  // The composition is the crop at its own size: no resampling, so the menu
  // keeps the sharpness the recording had. The README scales it to fit.
  const scale = 1
  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <div
        style={{
          position: 'absolute',
          left: -crop.x * scale,
          top: -crop.y * scale,
          width: sourceWidth * scale,
          height: sourceHeight * scale,
        }}
      >
        {children}
      </div>
    </AbsoluteFill>
  )
}
