import React from 'react'
import { Img, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'

export const BG = '#f4f5f7'
export const INK = '#1a1d21'
export const MUTED = '#6b7178'
export const RULE = '#d8dce1'
export const ACCENT = '#3d6ef5'
export const FONT =
  '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Helvetica Neue", Arial, sans-serif'
export const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'

/** The opening and closing card. */
export const TitleCard: React.FC<{
  kicker: string
  title: string
  detail?: string
  command?: string
  durationInFrames: number
  icon?: string
}> = ({ kicker, title, detail, command, durationInFrames, icon }) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const enter = spring({
    frame,
    fps,
    config: { damping: 200, stiffness: 110, mass: 1 },
    durationInFrames: 36,
  })
  const leave = interpolate(frame, [durationInFrames - 24, durationInFrames], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })
  const rise = interpolate(frame, [0, durationInFrames], [24, -24], {
    extrapolateRight: 'clamp',
  })
  return (
    <div
      style={{
        ...FRAME,
        width: '100%',
        height: '100%',
        fontFamily: FONT,
        color: INK,
        opacity: enter * leave,
        transform: `translateY(${rise}px)`,
      }}
    >
      <div style={{ maxWidth: COLUMN, display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div style={{ fontSize: 19, letterSpacing: '0.09em', color: MUTED, fontFamily: MONO }}>{kicker}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 22 }}>
          {icon ? <Img src={icon} style={{ width: 68, height: 68 }} /> : null}
          <div style={{ fontSize: 62, fontWeight: 650, letterSpacing: '-0.02em' }}>{title}</div>
        </div>
        {detail ? (
          <div style={{ fontSize: 25, color: MUTED, lineHeight: 1.5, maxWidth: 760 }}>{detail}</div>
        ) : null}
        {command ? (
          <div
            style={{
              marginTop: 20,
              padding: '15px 22px',
              borderRadius: 8,
              background: '#ffffff',
              border: `1px solid ${RULE}`,
              fontSize: 21,
              color: INK,
              fontFamily: MONO,
              alignSelf: 'flex-start',
            }}
          >
            {command}
          </div>
        ) : null}
      </div>
    </div>
  )
}
